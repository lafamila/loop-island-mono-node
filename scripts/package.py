"""검증한 파일만 모아 다시 실행할 수 있는 소스 배포본을 만든다."""
import os
from pathlib import Path
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'dist' / 'Loop-Island.zip'
ENTRIES = ['public', 'server', 'modeling', 'tests', 'docs', 'scripts', 'package.json',
           'tsconfig.json', 'Dockerfile', '.dockerignore', '.gitignore', '.env.example',
           'README.md', '루프 아일랜드.command']


def check(src):
    env = {key: os.environ[key] for key in ('PATH', 'HOME', 'LANG', 'TMPDIR') if key in os.environ}
    subprocess.run(['node', 'scripts/check.mjs'], cwd=src, env=env, check=True)
    subprocess.run(['npm', 'test', '--', '--test-reporter=dot'], cwd=src, env=env, check=True)
    if os.getenv('PLAYWRIGHT_CORE_PATH'):
        env['PLAYWRIGHT_CORE_PATH'] = os.environ['PLAYWRIGHT_CORE_PATH']
        subprocess.run(['node', 'scripts/browser.mjs', '--software'], cwd=src, env=env, check=True)


def build():
    build_id = os.getenv('LOOP_ISLAND_BUILD_ID', '')
    if build_id and (len(build_id) != 14 or not build_id.isascii() or not build_id.isdigit()):
        raise ValueError('빌드 ID는 예약한 KST 시각 14자리여야 합니다.')
    paths = subprocess.check_output(['git', 'ls-files', '-z', '--', *ENTRIES], cwd=ROOT)
    files = [Path(name.decode()) for name in paths.split(b'\0') if name]
    if not all((ROOT / item).exists() for item in ENTRIES):
        raise RuntimeError('원본 파일을 확인하세요.')
    OUTPUT.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='loop-island-zip-') as folder:
        scratch = Path(folder)
        target = scratch / OUTPUT.name
        with ZipFile(target, 'x', compression=ZIP_DEFLATED, compresslevel=8) as archive:
            archive.comment = build_id.encode('ascii')
            for relative in files:
                path = ROOT / relative
                if (path.is_symlink() or not path.resolve().is_relative_to(ROOT)
                        or any(piece in {'.data', '.git', 'node_modules'} for piece in relative.parts)
                        or path.suffix in {'.sqlite', '.db', '.dat', '.pem', '.key'}
                        or (path.name.startswith('.env') and path.name != '.env.example')):
                    raise RuntimeError(f'배포할 수 없는 경로: {relative}')
                archive.write(path, 'Loop-Island/' + relative.as_posix())
        with ZipFile(target) as archive:
            if archive.comment.decode('ascii') != build_id:
                raise RuntimeError('빌드 ID를 확인하세요.')
            if archive.testzip() is not None:
                raise RuntimeError('압축 파일 검사에 실패했어요.')
            if not archive.getinfo('Loop-Island/루프 아일랜드.command').external_attr >> 16 & 0o100:
                raise RuntimeError('macOS 실행 권한을 확인하세요.')
            archive.extractall(scratch)
        check(scratch / 'Loop-Island')
        target.replace(OUTPUT)
    print(f'{OUTPUT.name} · {len(files)} files · {OUTPUT.stat().st_size:,} bytes')


if __name__ == '__main__':
    build()
