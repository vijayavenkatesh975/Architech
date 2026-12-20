"""Create the portable source archive from an explicit list of deliverables."""

from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

files = [
    Path(name)
    for name in (
        ".env.example",
        ".gitignore",
        "package.json",
        "package-lock.json",
        "pytest.ini",
        "requirements.txt",
        "render.yaml",
        "README.md",
    )
]
for folder in ("app", "web", "scripts", "tests", "migrations", "examples"):
    files.extend(
        f
        for f in Path(folder).rglob("*")
        if f.is_file()
        and "__pycache__" not in f.parts
        and f.suffix not in (".log", ".pyc", ".db")
        and f.name != ".env"
    )
output = Path("Planora-AI.zip")
with ZipFile(output, "w", compression=ZIP_DEFLATED) as archive:
    for path in sorted(files):
        archive.write(path, Path("Planora-AI") / path)
with ZipFile(output) as archive:
    assert archive.testzip() is None
    assert "Planora-AI/web/dist/konva.min.js" in archive.namelist()
    assert "Planora-AI/web/sample.json" in archive.namelist()
    print(len(archive.filelist), "files verified,", output.stat().st_size, "bytes")
