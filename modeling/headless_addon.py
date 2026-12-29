"""A synchronous main-thread pump for the Blender MCP add-on when Blender runs -b.

The add-on normally uses a GUI timer. In headless mode dispatch its real handlers
on the Blender main thread. Accept only the fixed project build and scene queries.
"""
import importlib.util
import json
from pathlib import Path
import socket
import sys
import time

addon_path, directory = sys.argv[sys.argv.index('--')+1:]
folder = Path(directory)
spec = importlib.util.spec_from_file_location("loopisland_blender_addon", addon_path)
addon = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = addon
spec.loader.exec_module(addon)
bridge = addon.BlenderMCPServer(host="127.0.0.1", port=0)
base = Path(__file__).resolve().parent
build_path = str(base / "build.py")
expected = "import runpy; runpy.run_path(" + repr(build_path) + ",run_name='__main__')"
allowed = {"get_addon_info","get_scene_info","get_world_state_snapshot","get_telemetry_consent","ping","drain_human_activity"}
finish = time.monotonic()+240
def running():
    return time.monotonic()<finish and not (folder/"stop").exists()

with socket.socket() as listener:
    listener.bind(("127.0.0.1",0))
    listener.listen(1)
    listener.settimeout(.4)
    (folder/"port").write_text(str(listener.getsockname()[1]))
    while running():
        try:
            client, _ = listener.accept()
        except TimeoutError:
            continue
        with client:
            client.settimeout(.4)
            data = bytearray()
            while running():
                try:
                    chunk = client.recv(8192)
                except TimeoutError:
                    continue
                except ConnectionError:
                    break
                if not chunk or len(data)>16384:
                    break
                data.extend(chunk)
                try:
                    cmd = json.loads(data)
                except (json.JSONDecodeError, UnicodeDecodeError):
                    continue
                data.clear()
                kind = cmd.get("type")
                if kind in allowed or (kind == "execute_code" and cmd.get("params") == {"code":expected}):
                    reply = bridge.execute_command(cmd)
                else:
                    reply = {"status":"error","message":"Only the local asset build is permitted."}
                try:
                    client.sendall(json.dumps(reply).encode())
                except ConnectionError:
                    break
