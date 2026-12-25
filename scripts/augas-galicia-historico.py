#!/usr/bin/env python3
"""Backfill public historical daily summaries through documented portal forms.
Respect the published limits: <= 2 years for 3 variables, <= 5 years for one.
No credential used. Retain valid and interpolated values, exclude suspicious/error/missing.
"""
import argparse, concurrent.futures, datetime as dt, html, json, re, subprocess, time, pathlib, collections, tempfile
BASE='https://servizos.meteogalicia.gal/mgafos/estacionshistorico'
ROOT=pathlib.Path(__file__).resolve().parent.parent; DATA=ROOT/'public/data/caudal-historico/augas-galicia'; DATA.mkdir(parents=True,exist_ok=True)
WORK=None  # temporary working directory; never commit session cookies
ST={'30441':('141670','Sor-Baixo'),'30544':('140510','Ulla'),'30546':('140515','Arnego-Ulla'),'30552':('140530','Deza'),'30554':('140540','Ulla-Teo')}
END=dt.datetime.now(dt.timezone.utc).date()
START=None
# codes as shown by official form; every value has own validity code.
Q={'Caudal medio':('CAMed_AVG_0m',1),'Caudal mínimo':('CAMed_MIN_0m',2),'Caudal máximo':('CAMed_MAX_0m',3)}
H={'Nivel medio':('NAMed_AVG_0m',4)}
def curl(args): return subprocess.run(['curl','-fsSL','--max-time','35',*args],capture_output=True,check=True)
def get_form(new,tag):
 jar=WORK/(tag+'.cookies'); p=WORK/(tag+'.form.html')
 curl(['-b',str(jar),'-c',str(jar),BASE+'/listVariablesDiarias.action?idEst='+new,'-o',str(p)])
 form=re.search(r'<form id="form_3".*?</form>',p.read_text(),re.S)
 if not form: raise RuntimeError('missing daily form '+new)
 f=form.group()
 fields=dict((html.unescape(k),html.unescape(v)) for k,v in re.findall(r'<input[^>]*?type="hidden"[^>]*?name="([^"]+)"\s+value="([^"]*)"',f,re.S))
 if fields.get('idEstacion')!=new or fields.get('idIntervalo')!='3': raise RuntimeError('form station mismatch')
 variables={}
 for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>',f,re.S):
  m=re.search(r'name="(3_\d+)"',row); dm=re.search(r'<td>(\d{2}-\d{2}-\d{4})</td>',row)
  if m and dm: variables[m.group(1)]=(dt.datetime.strptime(dm.group(1),'%d-%m-%Y').date(),html.unescape(re.sub('<[^>]+>',' ',row)).strip())
 return jar,fields,variables
def download(new,group,start,end,tag):
 path=WORK/(tag+'.html')
 if path.exists(): return path.read_text()
 jar,fields,variables=get_form(new,tag)
 if not set(group)<=set(variables): raise RuntimeError('unavailable variables '+new+' '+str(set(group)-set(variables)))
 fields.update(dataIni=start.strftime('%d/%m/%Y'),dataFin=end.strftime('%d/%m/%Y'),**{v:'true' for v in group},consultar_3='CONSULTAR')
 args=['-b',str(jar),'-c',str(jar),'-e',BASE+'/historico.action?idEst='+new,'-o',str(path),BASE+'/consultar.action']
 for k,v in fields.items(): args.extend(['--data-urlencode',k+'='+v])
 curl(args)
 return path.read_text()
def parse(s,group,start,end):
 codes={code:idx for code,idx in group.values()}; result={}; rejected=collections.Counter(); counts=collections.Counter()
 for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>',s,re.S|re.I):
  cols=[html.unescape(re.sub('<[^>]+>','',i)).strip() for i in re.findall(r'<td\b[^>]*>(.*?)</td>',row,re.S|re.I)]
  if len(cols)!=6 or cols[2] not in codes: continue
  day=dt.datetime.strptime(cols[1],'%d-%m-%Y').date()
  if not start<=day<end: continue
  counts[cols[2]]+=1
  try:v=float(cols[4].replace(',','.'))
  except ValueError: continue
  idx=codes[cols[2]]
  if cols[0] not in ('1','5') or v<=-9999 or (idx in (1,2,3) and v<0) or (idx<=3 and cols[5]!='m3/s') or (idx>=4 and cols[5]!='m'):
   rejected[cols[0]]+=1; continue
  key=int(day.strftime('%Y%m%d'))
  result.setdefault(key,{})[idx]=v
 if not counts: raise RuntimeError('no rows in valid response')
 return result,dict(counts),dict(rejected)
def process(item):
 old,(new,name)=item
 _,_,vars=get_form(new,old+'_initial')
 print(old,name,'availability',vars,flush=True)
 target=DATA/(old+'.json')
 existing=json.loads(target.read_text()) if target.exists() else {}
 result={a[0]:{i:v for i,v in enumerate(a[1:],1) if v is not None} for a in existing.get('days',[])}
 logs=[]; failed=False
 for group,step,label in [(Q,730,'Q'),(H,1825,'H')]:
  active={k:v for k,(_,labeltext) in vars.items() for label,v in group.items() if label in ' '.join(labeltext.split())}
  if not active: raise RuntimeError(f'{old}: missing {label} variables')
  start=min(vars[k][0] for k in active)
  if START: start=max(start,START)
  elif existing.get('until'):
   start=max(start,dt.datetime.strptime(str(existing['until']),'%Y%m%d').date()-dt.timedelta(days=7))
  # Current periods first, so useful baseline is retained on partial download.
  end=END
  while end>start:
   lo=max(start,end-dt.timedelta(days=step)); tag=f'{old}_{label}_{lo}_{end}'
   try:
    s=download(new,active,lo,end,tag)
    got,counts,rejected=parse(s,active,lo,end)
    for k,m in got.items(): result.setdefault(k,{}).update(m)
    logs.append({'from':str(lo),'to_exclusive':str(end),'variables':label,'rows':counts,'excluded':rejected})
    print(old,label,lo,end,len(got),counts,rejected,flush=True)
   except Exception as e:
    failed=True; print(old,label,'FAILED',lo,end,str(e)[:250],flush=True); logs.append({'from':str(lo),'to_exclusive':str(end),'variables':label,'error':str(e)[:250]})
   end=lo; time.sleep(.5)
 # Keep successful, validated periods even if the historical portal has gaps.
 # A failed run exits nonzero and preserves previously cached rows.
 days=[]
 for k,v in sorted(result.items()):
  a=[k]+[v.get(i) for i in range(1,7)]
  if a[1] is not None and a[2] is not None and a[2]>a[1]: a[2]=None
  if a[1] is not None and a[3] is not None and a[3]<a[1]: a[3]=None
  if any(x is not None for x in a[1:]): days.append(a)
 if not days: raise RuntimeError(f'{old}: no historical observations')
 notes='Resúmenes diarios oficiales UTC; valores originales e interpolados; se excluyen códigos 0, 2, 3 y 9. Nivel medio en m; caudal en m³/s. Huecos y extremos de nivel ausentes quedan null.'
 j={'source':'augas-galicia','station':old,'officialStation':new,'name':name,'credit':'Augas de Galicia · MeteoGalicia (Xunta de Galicia)','license':'CC BY-SA 4.0','sourceUrl':BASE+'/historico.action?idEst='+new,'retrieved':str(dt.datetime.now(dt.timezone.utc).date()),'until':days[-1][0],'notes':notes,'days':days}
 tmp=target.with_suffix('.tmp'); tmp.write_text(json.dumps(j,ensure_ascii=False,separators=(',',':'))+'\n'); tmp.replace(target)
 if failed: raise RuntimeError(f'{old}: one or more periods failed (see output); successful days retained')
 return old,len(result)
if __name__=='__main__':
 parser=argparse.ArgumentParser(description=__doc__)
 parser.add_argument('stations',nargs='*',choices=list(ST),help='app station IDs (default: all five)')
 parser.add_argument('--from',dest='start',type=dt.date.fromisoformat,help='explicit inclusive start; otherwise refresh the last week or backfill new stations')
 parser.add_argument('--until',type=dt.date.fromisoformat,default=END,help='exclusive end (default: current UTC day)')
 args=parser.parse_args(); START=args.start; END=args.until
 if START and START>=END: parser.error('--from must precede --until')
 items=[(k,v) for k,v in ST.items() if not args.stations or k in args.stations]; items.sort(key=lambda i:i[0]!='30552')
 with tempfile.TemporaryDirectory(prefix='river-guide-galicia-') as tmp:
  WORK=pathlib.Path(tmp)
  with concurrent.futures.ThreadPoolExecutor(max_workers=2) as e:
   futures=[e.submit(process,item) for item in items]; errors=[]
   for f in futures:
    try: print('DONE',f.result(),flush=True)
    except Exception as exc: errors.append(str(exc)); print('ERROR',exc,flush=True)
   if errors: raise SystemExit(1)
