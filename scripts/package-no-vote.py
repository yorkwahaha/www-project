"""Build the local no-vote candidate from a frozen working-tree source snapshot."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MARKER = b"LOCAL_ONLY / RELEASE_NO_GO / NO_VOTE_ACCEPTANCE\n"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def archive(path, contents):
    with path.open("xb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.USTAR_FORMAT) as tar:
            for name, data in sorted(contents.items()):
                entry = tarfile.TarInfo(name)
                entry.size = len(data)
                entry.mode = 0o644
                tar.addfile(entry, io.BytesIO(data))


def run(*args, cwd):
    return subprocess.run(args, cwd=cwd, check=True, stdout=subprocess.PIPE).stdout


def package(destination):
    if destination.exists():
        raise SystemExit("Choose a new output directory.")
    scopes = ["src", "public", "migrations", "scripts/migrate.mjs",
              "package.json", "package-lock.json", "tsconfig.json"]
    if run("git", "ls-files", "--others", "--exclude-standard", "--", *scopes, cwd=ROOT):
        raise SystemExit("Untracked build inputs require review before packaging.")
    names = run("git", "ls-files", "-z", "--", *scopes, cwd=ROOT).decode().split("\0")
    inputs = {name: (ROOT / name).read_bytes() for name in names if name}
    npm = "npm.cmd" if os.name == "nt" else "npm"
    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp)
        for name, data in inputs.items():
            path = source / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        run(npm, "ci", "--include=dev", "--ignore-scripts", "--no-audit",
            "--no-fund", "--prefer-offline", cwd=source)
        run(npm, "run", "build", cwd=source)
        clean_env = {k: v for k, v in os.environ.items() if not k.startswith(
            ("USER_AUTH_", "CREATOR_SESSION_", "LOGIN_SESSION_", "NODE_OPTIONS"))}
        subprocess.run(["node", str(ROOT / "scripts/check-no-vote.mjs"), "--build"],
                       cwd=source, env=clean_env, check=True)
        dist = {p.relative_to(source).as_posix(): p.read_bytes()
                for p in (source / "dist").rglob("*") if p.is_file()}
        if "dist/index.js" not in dist or "dist/lifecycle-scheduler.js" not in dist:
            raise SystemExit("Missing runtime entry point.")
        contents = {name: data for name, data in inputs.items()
                    if not name.startswith("src/") and name != "tsconfig.json"}
        contents.update(dist)
        contents["LOCAL_ONLY_RELEASE_NO_GO.txt"] = MARKER
        destination.mkdir(parents=True, exist_ok=False)
        archive(destination / "source.tar.gz", inputs)
        archive(destination / "www-no-vote.tar.gz", contents)
        manifest = {
            "classification": MARKER.decode().strip(),
            "base_commit": run("git", "rev-parse", "HEAD", cwd=ROOT).decode().strip(),
            "node": run("node", "--version", cwd=source).decode().strip(),
            "npm": run(npm, "--version", cwd=source).decode().strip(),
            "archives": {name: sha((destination / name).read_bytes())
                         for name in ["source.tar.gz", "www-no-vote.tar.gz"]},
            "files": {name: sha(data) for name, data in sorted(contents.items())},
        }
        (destination / "manifest.json").write_bytes(
            (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    package(parser.parse_args().output.resolve())
