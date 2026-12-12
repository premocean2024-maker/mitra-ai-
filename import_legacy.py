"""Convert an old NOVA/NEXA local SQLite DB into a private browser import file.
Run locally: python import_legacy.py "C:\\path\\to\\nova.db"
Never upload the exported file to GitHub or send it to strangers.
"""
import argparse, sqlite3, json
from pathlib import Path

def convert(source, output):
    src=Path(source).resolve(); dst=Path(output).resolve()
    if not src.is_file(): raise FileNotFoundError(src)
    if dst.exists(): raise FileExistsError('Output already exists; choose another filename.')
    with sqlite3.connect(src.as_uri()+'?mode=ro',uri=True) as con:
        con.row_factory=sqlite3.Row
        data={}
        for table in ('messages','notes','tasks'):
            data[table]=[dict(r) for r in con.execute(f'SELECT * FROM {table} ORDER BY id')]
    dst.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Private export written:',dst)
    print('Use MITRA > Import old data. Keep the file private; MITRA imports the latest 100 messages.')
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('source');parser.add_argument('--output',default='private-legacy-workspace.json');a=parser.parse_args();convert(a.source,a.output)
