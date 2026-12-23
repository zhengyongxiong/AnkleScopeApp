"""Package prebuilt R4 assets. Never scan a user's database or credentials."""
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else ROOT.parent/'output'/'AnkleScope-Mobile'
OUT.mkdir(parents=True, exist_ok=True)
top = [
    '.gitignore', '.npmrc', '.node-version', 'wrangler.jsonc', 'package.json', 'package-lock.json', 'README.md',
    '启动踝界.command', '打开康复师工作台.command', '安卓USB连接.command',
]
folders = {
    'docs': ['BLE.md', 'Verification.md', 'THIRD_PARTY_LICENSES.txt'],
    'firmware': ['main.py', 'r4.py'],
    'shared': ['telemetry.mjs'],
    'server': ['auth.mjs', 'identity.mjs', 'store.mjs', 'start.mjs', 'http.mjs', 'workspace.mjs', 'worker.mjs', 'relay.mjs'],
    'dist': ['orbit-sync.js', 'orbit-sync.css', 'sw.js'],
    'public': ['heel.webp', 'wearable.webp', 'heel.bin', 'app.webmanifest', 'icon192.png',
               'icon512.png', 'maskable.png', 'index.html'],
}
folders['dist'] += folders['public']
for folder, endings in [('src', {'.jsx', '.mjs', '.css'}), ('tests', {'.mjs', '.py'}),
                        ('scripts', {'.mjs', '.js', '.py'})]:
    folders[folder] = sorted(p.name for p in (ROOT / folder).iterdir()
                             if not p.name.startswith('.') and p.suffix in endings)
files = [(ROOT/item, item) for item in top]
for folder, names in folders.items():
    files.extend((ROOT/folder/name, folder+'/'+name) for name in names)
for name in ('Android-Quickstart.pdf', 'AnkleScope-R4.mp4', 'AnkleScope-R4.png',
             'AnkleScope-R4-demo.csv', 'AnkleScope-R4-demo.pdf'):
    if (OUT/name).is_file():
        files.append((OUT/name, name if name.startswith('Android') else 'examples/'+name))

def release(label, entries):
    target = OUT/(label+'.zip')
    for item, name in entries:
        if item.is_symlink() or not item.is_file():
            raise ValueError(name)
        if not (item.resolve().is_relative_to(ROOT) or item.resolve().parent == OUT):
            raise ValueError(name)
        if any(x in name for x in ('.private', '.sqlite', 'node_modules', '.pem', '.key', 'therapist.txt')):
            raise ValueError(name)
        if name.endswith('.command') and not (item.stat().st_mode&0o100):
            raise ValueError('Expected executable: '+name)
    with ZipFile(target, 'w', compression=ZIP_DEFLATED, compresslevel=8) as z:
        for item, name in entries:
            z.write(item, label+'/'+name)
    with ZipFile(target) as z:
        if z.testzip() or len(set(z.namelist())) != len(entries):
            raise ValueError('Archive verification failure')
        print(label, len(entries), 'files,', target.stat().st_size, 'bytes')

release('ESP32-R4', [(item, name) for item, name in files
                     if name.startswith('firmware/') or name=='docs/BLE.md'])
release('AnkleScope-R4', files)
