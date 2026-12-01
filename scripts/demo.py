"""Run the sample Skills in an isolated Skill Center, optionally across restarts."""
from __future__ import annotations

import argparse
from contextlib import ExitStack
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile


def reusable_profile(directory: Path, samples: Path) -> Path:
    root = directory.expanduser().resolve()
    marker = '.skill-center-demo-v1'
    if (root / marker).is_file():
        return root
    if root.exists():
        raise ValueError('Choose a new directory or an existing Skill Center demo profile.')
    root.parent.mkdir(parents=True, exist_ok=True)
    # Publish a complete profile once. Later launches keep the user's sample set and database.
    with tempfile.TemporaryDirectory(dir=root.parent, prefix='skill-center-demo-init-') as temp:
        staged = Path(temp) / 'profile'
        shutil.copytree(samples, staged / '.codex' / 'skills')
        (staged / marker).touch()
        staged.rename(root)
    return root


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8767)
    parser.add_argument('--open', action='store_true')
    parser.add_argument('--profile', type=Path, help='Keep the demo skills and local data in this dedicated directory.')
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error('Use a port between 1024 and 65535.')
    with socket.socket() as probe:
        try:
            probe.bind(('127.0.0.1', args.port))
        except OSError:
            parser.error('The demo port is already occupied. Choose another --port.')
    package = Path(__file__).resolve().parent.parent
    samples = package / 'examples' / 'skills'
    with ExitStack() as stack:
        if args.profile:
            try:
                root = reusable_profile(args.profile, samples)
            except (OSError, ValueError) as error:
                parser.error(str(error))
        else:
            root = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix='skill-center-demo-')))
            shutil.copytree(samples, root / '.codex' / 'skills')
        environment = dict(os.environ)
        environment.update(CODEX_HOME=str(root / '.codex'), SKILL_CENTER_HOME=str(root / 'center'), PYTHONIOENCODING='utf-8')
        environment.pop('SKILL_PROJECT_ROOTS', None)
        command = [sys.executable, str(package / 'scripts' / 'serve_dashboard.py'), '--port', str(args.port)]
        if args.open:
            command.append('--open')
        print(f'Demo: http://127.0.0.1:{args.port}/my-skills.html', flush=True)
        if args.profile:
            print(f'Reusable demo profile: {root}', flush=True)
        print('Your installed skills are not scanned. Press Ctrl+C to stop.', flush=True)
        process = subprocess.Popen(command, env=environment)
        try:
            return process.wait()
        except KeyboardInterrupt:
            return 0
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)


if __name__ == '__main__':
    raise SystemExit(main())
