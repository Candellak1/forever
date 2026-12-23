"""Isolated test profiles and a temporary chat history on loopback."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def server_for(messages, root=ROOT):
    with tempfile.TemporaryDirectory() as folder:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        env = dict(PATH=os.environ['PATH'], FOREVER_DATA=folder, FOREVER_HOST='127.0.0.1', PORT=str(port))
        subprocess.run(['node', 'server/setup.mjs'], cwd=root, env=env, stdout=subprocess.DEVNULL, check=True)
        profiles = json.loads((Path(folder) / 'links.json').read_text())
        (Path(folder) / 'db.json').write_text(json.dumps(dict(seq=len(messages), messages=messages, media={})))
        server = subprocess.Popen(['node', 'server/index.mjs'], cwd=root, env=env, stdout=subprocess.PIPE)
        try:
            assert server.stdout.readline() and server.poll() is None
            yield f'http://127.0.0.1:{port}', [profile['key'] for profile in profiles]
        finally:
            server.terminate()
            server.wait(timeout=5)
