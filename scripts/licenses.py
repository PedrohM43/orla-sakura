"""Collect distribution notices from the actual locked JavaScript / Rust dependencies."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/licenses'
OUT.mkdir(exist_ok=True, parents=True)


def notices(directory):
    return sorted(p for p in directory.iterdir() if p.is_file() and
                  re.match(r'(LICEN[SC]E|COPYING|NOTICE|UNLICENSE|COPYRIGHT)([-._].*)?$',p.name,re.I))


def include(name, version, base):
    paths = notices(base)
    if not paths:
        raise FileNotFoundError(f'License not found for {name}')
    return '\n'.join(['\n'+'='*76, f'{name}  {version}'] + [
        f'\n{p.name}\n\n'+p.read_text(encoding='utf-8').strip() for p in paths])+'\n'


def main():
    packages = set(json.loads((ROOT/'package.json').read_text())['dependencies']) | {'scheduler'}
    js = []
    for package in sorted(packages):
        base = ROOT / 'node_modules' / package
        data = json.loads((base/'package.json').read_text(encoding='utf-8'))
        if package == '@browsermt/bergamot-translator':
            assert (OUT/'MPL-2.0.txt').is_file()
            continue
        js.append(include(package, data['version'], base))
    for item in ('NOTICE.md','THIRD_PARTY_LICENSES.md'):
        shutil.copyfile(ROOT/'node_modules/@zxcvbn-ts/language-common'/item,OUT/('zxcvbn-'+item))
    meta = json.loads(subprocess.check_output(
        ['cargo','metadata','--format-version','1','--locked'],cwd=ROOT))
    crates = [include(info['name'],info['version'],Path(info['manifest_path']).parent)
              for info in meta['packages'] if info['source'] is not None]
    for file, data in (('web',js),('rust',crates)):
        (OUT / (file+'.txt')).write_text(''.join(data),encoding='utf-8',newline='\n')
    if len(sys.argv)>1:
        shutil.copyfile(Path(sys.argv[1])/'LICENSE',OUT/'Chromium.txt')
    assert (OUT/'Chromium.txt').is_file()
    print(f'{len(js)} JS/font packages, {len(crates)} Rust packages, Chromium, EasyList.')
    shutil.copyfile(ROOT/'shields/lists/README.md',OUT/'EasyList.md')


if __name__ == '__main__':
    main()
