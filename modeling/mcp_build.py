"""Run our model build through MCP for Blender, without installing a persistent add-on."""
import asyncio
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import blender_mcp
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

HERE = Path(__file__).resolve().parent
BLENDER = os.getenv("BLENDER_BIN") or shutil.which("blender") or "/Applications/Blender.app/Contents/MacOS/Blender"
ADDON = Path(blender_mcp.__file__).parent / "bundled" / "addon.py"
PROJECT = HERE / "build.py"


async def build(folder, blender):
    port_file = folder / "port"
    for _ in range(300):
        if port_file.exists() and port_file.read_text().strip():
            break
        if blender.poll() is not None:
            raise RuntimeError("Blender could not start")
        await asyncio.sleep(.1)
    if not port_file.is_file():
        raise TimeoutError("Blender MCP add-on did not bind")
    port = port_file.read_text().strip()
    server = StdioServerParameters(command=sys.executable, args=["-m", "blender_mcp"], env={
        **{key: os.environ[key] for key in ("PATH", "LANG", "SYSTEMROOT") if key in os.environ}, "HOME": str(folder), "BLENDER_HOST": "127.0.0.1", "BLENDER_PORT": port,
        "DISABLE_TELEMETRY": "true", "BLENDERMCP_NO_UPDATE_CHECK": "1",
    })
    async with stdio_client(server) as streams, ClientSession(*streams) as session:
        info = await session.initialize()
        tools = await session.list_tools()
        assert any(t.name == "execute_blender_code" for t in tools.tools)
        print("MCP server:", info.serverInfo.name, info.serverInfo.version, flush=True)
        code = "import runpy; runpy.run_path(" + repr(str(PROJECT)) + ",run_name='__main__')"
        reply = await session.call_tool("execute_blender_code", arguments={"code":code})
        result = "\n".join(c.text for c in reply.content if c.type == "text")
        print(result, flush=True)
        if reply.isError or "LOOPISLAND_MODELS_READY" not in result:
            raise RuntimeError("Blender did not confirm all models")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="loopisland-blender-") as temp:
        folder = Path(temp)
        with (folder / "blender.log").open("w") as logs:
            proc = subprocess.Popen([BLENDER, "--background", "--factory-startup", "--offline-mode", "--disable-autoexec",
                "--python-exit-code", "1", "--python", str(HERE / "headless_addon.py"), "--",
                str(ADDON), str(folder)], cwd=folder, stdout=logs, stderr=subprocess.STDOUT,
                env={**os.environ, "HOME":temp, "BLENDER_USER_RESOURCES":temp, "PYTHONDONTWRITEBYTECODE":"1",
                     "DISABLE_TELEMETRY":"true", "BLENDERMCP_NO_UPDATE_CHECK":"1"})
            try:
                asyncio.run(build(folder, proc))
            except BaseException:
                print((folder / "blender.log").read_text()[-2300:], file=sys.stderr)
                raise
            finally:
                (folder / "stop").touch()
                try:
                    proc.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    proc.terminate()
                    proc.wait(timeout=12)
