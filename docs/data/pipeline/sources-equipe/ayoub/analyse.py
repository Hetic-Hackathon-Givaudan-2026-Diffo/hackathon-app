# Analyse buzz vs tendance + previsions. Usage : python analyse.py (depuis le dossier analyse/ ; ou python analyse/analyse.py depuis la racine)
# Dependances : pip install pandas numpy statsmodels reportlab matplotlib
import os; BASE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(BASE,"..","outputs")
import json, warnings; warnings.filterwarnings("ignore")
import pandas as pd, glob, re
d={}
for f in sorted(glob.glob(os.path.join(BASE,"..","data","raw","google_trends","*.csv"))):
    name=os.path.basename(f)[:-4]
    df=pd.read_csv(f,sep=';',encoding='utf-8-sig')
    df=df[df.partiel.astype(str)!='True']
    d[name]=df.set_index(pd.to_datetime(df.semaine))['valeur'].astype(float)
import numpy as np, pandas as pd
from statsmodels.tsa.exponential_smoothing.ets import ETSModel
rng=np.random.default_rng(42); np.random.seed(42)
QS=[10,25,50,75,90]

def classify(s):
    r4=s.rolling(4).mean(); pk=r4.max(); cur=s[-12:].mean(); med=max(s.median(),0.5)
    m=dict(pic=round(float(s.max()/med),1), cur=round(float(cur),1), cur_vs_pic=round(float(cur/pk),2),
           yoy=round(float((s[-52:].mean()+1)/(s[-104:-52].mean()+1)),2),
           yoy26=round(float((s[-26:].mean()+1)/(s[-78:-52].mean()+1)),2),
           date_pic=str(r4.idxmax().date()), sem_50=int((r4>=pk/2).sum()))
    if m['pic']>=8 and m['cur_vs_pic']<0.3: c='buzz'
    elif m['yoy']>=1.25: c='montante'
    elif m['yoy']>=1.05: c='forte'
    elif m['yoy']>=0.92: c='stable'
    else: c='declin'
    return c,m

def season(s):
    y=np.log1p(s); tr=y.rolling(53,center=True).mean(); det=(y-tr).dropna()
    woy=det.index.isocalendar().week.clip(upper=52).values
    prof=det.groupby(woy).median()
    prof=pd.concat([prof.iloc[-3:],prof,prof.iloc[:3]]).rolling(5,center=True).mean().iloc[3:-3]
    prof=prof-prof.mean()
    st=1-np.var(det.values-prof.loc[woy].values)/np.var(det.values)
    return prof, float(st)

def seas_at(prof,idx): return prof.loc[idx.isocalendar().week.clip(upper=52).values].values

def fit(y):
    best=None
    for tr,dp in [(None,False),('add',True)]:
        r=ETSModel(y,error='add',trend=tr,damped_trend=dp).fit(disp=False,maxiter=2000)
        if best is None or r.aic<best.aic: best=r
    return best

def fc6(ya,h,n=2000):
    r=fit(ya); sm=np.asarray(r.simulate(h,repetitions=n,anchor='end',random_errors='bootstrap',rng=np.random.default_rng(42)))
    return sm, r

def run6(s,prof,use_s,h=26):
    y=np.log1p(s); sa=seas_at(prof,s.index) if use_s else 0
    ya=pd.Series(y.values-sa,index=s.index)
    sm,r=fc6(ya,h); fidx=pd.date_range(s.index[-1]+pd.Timedelta(weeks=1),periods=h,freq='7D')
    fs=seas_at(prof,fidx) if use_s else 0
    return sm,fs,fidx,r

out={}; summary=[]
for k,s in d.items():
    c,m=classify(s); prof,st=season(s); use_s=(st>=0.4 and c!='buzz')
    # --- calibration via rolling backtests (log scale) ---
    zs=[]; bt=None
    for o in range(len(s)-26-12*6, len(s)-26+1, 6):
        sub=s.iloc[:o]; sm,fs,fidx,_=run6(sub,prof,use_s)
        med=np.median(sm,axis=1); lo,hi=np.percentile(sm,[10,90],axis=1)
        act=np.log1p(s.iloc[o:o+26].values)-fs
        hw=np.maximum((hi-lo)/2,1e-3); zs+=list(np.abs(act-med)/hw)
    infl=max(1.0,float(np.quantile(zs,0.8)))
    # backtest display: origin = last-26
    sub=s.iloc[:-26]; sm,fs,fidx,_=run6(sub,prof,use_s)
    med=np.median(sm,axis=1); sm2=med[:,None]+(sm-med[:,None])*infl
    bq=np.clip(np.expm1(np.percentile(sm2,QS,axis=1)+fs),0,None); act=s.values[-26:]
    bt=dict(t=[str(x.date()) for x in fidx],q=np.round(bq,1).tolist(),
            mae=round(float(np.mean(np.abs(bq[2]-act))),1), cov=round(float(np.mean((act>=bq[0])&(act<=bq[4]))),2))
    # --- final 6m ---
    sm,fs,fidx,r=run6(s,prof,use_s)
    med=np.median(sm,axis=1); sm2=med[:,None]+(sm-med[:,None])*infl
    q6=np.clip(np.expm1(np.percentile(sm2,QS,axis=1)+fs),0,None)
    # --- 5y Monte Carlo scenario model (annual damped growth) ---
    mo=s.resample('MS').mean(); mo=mo[mo.index<'2026-12-01']
    L0=np.log1p(s[-26:].mean()) - (np.mean(seas_at(prof,s.index[-26:])) if use_s else 0)
    ann=np.log((mo.rolling(12).mean()+1)/(mo.rolling(12).mean().shift(12)+1)).dropna()
    g0=float(np.log((s[-52:].mean()+1)/(s[-104:-52].mean()+1)))
    sd_g=float(max(0.10,min(0.6,ann.std())))
    N=5000; H=60
    g=rng.normal(g0,sd_g*0.5,N)            # incertitude sur la croissance actuelle
    phi=rng.uniform(0.2,0.7,N)             # vitesse d'essoufflement (par an)
    sig_m=sd_g/np.sqrt(12)                 # chocs mensuels (marche aleatoire)
    t=np.arange(1,H+1)/12.0
    # cumulative damped growth: g*(1-phi^t)/(1-phi) / scaled to continuous
    cum=g[:,None]*(1-phi[:,None]**t[None,:])/(-np.log(phi[:,None]))
    shocks=np.cumsum(rng.normal(0,sig_m,(N,H)),axis=1)
    midx=pd.date_range(mo.index[-1]+pd.offsets.MonthBegin(1),periods=H,freq='MS')
    ms=np.array([np.mean(seas_at(prof,pd.date_range(x,periods=4,freq='7D'))) for x in midx]) if use_s else 0
    paths=L0+cum+shocks+ms
    q5=np.clip(np.expm1(np.percentile(paths,QS,axis=0)),0,None)
    out[k]=dict(classe=c,m=m,saison=use_s,saison_force=round(st,2),
        saison_pic=int(prof.idxmax()),saison_creux=int(prof.idxmin()),infl=round(infl,2),
        modele6=('tendance amortie' if r.model.trend else 'niveau sans tendance'),
        hist=dict(t=[str(x.date()) for x in s.index],v=s.values.astype(int).tolist()),
        f6=dict(t=[str(x.date()) for x in fidx],q=np.round(q6,1).tolist()),bt=bt,
        mhist=dict(t=[str(x.date()) for x in mo.index],v=np.round(mo.values,1).tolist()),
        f5=dict(t=[str(x.date()) for x in midx],q=np.round(q5,1).tolist()),g0=round(g0,3),sd_g=round(sd_g,2))
    print(f"{k:14s} {c:9s} saison={use_s} infl={infl:.2f} bt mae={bt['mae']} cov80={bt['cov']} | cur={m['cur']} 6m={q6[2][-1]:.0f} [{q6[0][-1]:.0f}-{q6[4][-1]:.0f}] | 5y={q5[2][-1]:.0f} [{q5[0][-1]:.0f}-{q5[4][-1]:.0f}] g0={g0:.2f} sd={sd_g:.2f}")
json.dump(out,open(os.path.join(OUT,'model.json'),'w',encoding='utf-8'),ensure_ascii=False)
import json,warnings; warnings.filterwarnings("ignore")
import datetime as dt; M=json.load(open(os.path.join(OUT,'model.json'),encoding='utf-8'))
NOMS={'hojicha':'Hojicha','hot_honey':'Hot honey (miel pimenté)','smash_burger':'Smash burger','matcha':'Matcha','yuzu':'Yuzu',
 'crookie':'Crookie','prime_drink':'Prime (boisson)','chamoy_pickle':'Chamoy pickle','lunchly':'Lunchly','grimace_shake':'Grimace shake'}
CL={'montante':'Tendance montante','forte':'Tendance forte, croissance qui ralentit','stable':'Tendance stable','declin':'Tendance installée qui s’essouffle','buzz':'Buzz retombé'}
FAM={'montante':'tendance','forte':'tendance','stable':'installee','declin':'installee','buzz':'buzz'}
MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']
def wk2m(w): return MOIS[dt.date.fromisocalendar(2025,int(w),3).month-1]
def mois(s): y,m,_=s.split('-'); return f"{MOIS[int(m)-1]} {y}"
def pct(a,b): return round((a/b-1)*100) if b>0 else 0
for k,v in M.items():
    m=v['m']; c=v['classe']; q6=v['f6']['q']; q5=v['f5']['q']
    e6=[q6[i][-1] for i in range(5)]; e5=[q5[i][-1] for i in range(5)]
    # moyenne sur les 6 mois prévus vs 6 derniers mois
    h=v['hist']['v']; last26=sum(h[-26:])/26; f26=sum(q6[2])/26
    v['nom']=NOMS[k]; v['label']=CL[c]; v['famille']=FAM[c]
    v['k6']=dict(moy_passe=round(last26,1),moy_prev=round(f26,1),var=pct(f26+0.0,last26) if last26>=3 else None,fin=e6)
    v['k5']=dict(fin=e5)
    t=[]
    if c=='buzz':
        t.append(f"Pic très brutal ({mois(m['date_pic'])}) : au sommet, l’intérêt était environ {round(m['pic'])} fois plus haut que d’habitude. Il ne reste aujourd’hui que {round(m['cur_vs_pic']*100)} % du niveau du pic, et l’intérêt n’est resté au-dessus de la moitié du pic que {m['sem_50']} semaines.")
        t.append("C’est la signature d’un buzz : une montée explosive, souvent portée par les réseaux sociaux ou un lancement, puis un effondrement rapide.")
        t.append(f"Prévision 6 mois : l’intérêt devrait rester bas (environ {e6[2]:.0f} sur 100 en fin de période). La borne haute ({e6[4]:.0f}) correspond au risque d’un petit regain, pas à un scénario probable.")
    else:
        g=round((m['yoy']-1)*100)
        t.append(f"Sur les 12 derniers mois, l’intérêt moyen est {'plus haut' if g>=0 else 'plus bas'} de {abs(g)} % que sur les 12 mois précédents. Aucun pic isolé : le pic n’est que {str(m['pic']).replace('.',',')} fois le niveau habituel, et l’intérêt reste au-dessus de la moitié de son maximum depuis {m['sem_50']} semaines.")
        if c=='montante': t.append("C’est la signature d’une vraie tendance : une hausse régulière, durable, sans effondrement.")
        elif c=='forte': t.append("C’est une tendance de fond déjà bien installée, dont la croissance commence à ralentir : on approche peut-être d’un plateau.")
        else: t.append("C’est une tendance qui a eu son moment fort et qui s’use doucement, sans s’effondrer comme un buzz.")
        if v['saison']: t.append(f"Effet saisonnier net : les recherches montent vers {wk2m(v['saison_pic'])} et baissent vers {wk2m(v['saison_creux'])}. La baisse récente est en partie saisonnière, la prévision en tient compte.")
        t.append(f"Prévision 6 mois : moyenne attendue d’environ {f26:.0f} contre {last26:.0f} sur les 6 derniers mois ; en fin de période, entre {e6[0]:.0f} et {e6[4]:.0f} dans 8 cas sur 10.")
    t.append(f"Projection 5 ans (fin 2031) : valeur centrale {e5[2]:.0f}, fourchette 80 % de {e5[0]:.0f} à {e5[4]:.0f}. À lire comme un scénario, pas comme une prédiction.")
    bt=v['bt']; t.append(f"Test sur le passé : en cachant les 6 derniers mois au modèle, l’erreur moyenne a été de {('%.1f'%bt['mae']).replace('.',',')} points et {round(bt['cov']*100)} % des vraies valeurs sont tombées dans la zone 80 %.")
    v['texte']=t
json.dump(M,open(os.path.join(OUT,'model_fr.json'),'w',encoding='utf-8'),ensure_ascii=False)
for k,v in M.items(): print(k,v['label'],v['k6']['var'])
h=open(os.path.join(BASE,"template.html"),encoding="utf-8").read().replace("__DATA__",json.dumps(M,ensure_ascii=False,separators=(",",":")))
open(os.path.join(OUT,"tableau_de_bord.html"),"w",encoding="utf-8").write(h)
import pandas as pd
pd.DataFrame([dict(produit=v["nom"],classement=v["label"],date_pic=v["m"]["date_pic"],pic_sur_habituel=v["m"]["pic"],evol_1an_pct=round((v["m"]["yoy"]-1)*100),niveau_actuel=v["m"]["cur"],prev6m_median=v["k6"]["fin"][2],prev6m_bas80=v["k6"]["fin"][0],prev6m_haut80=v["k6"]["fin"][4],fin2031_median=v["k5"]["fin"][2],fin2031_bas80=v["k5"]["fin"][0],fin2031_haut80=v["k5"]["fin"][4],erreur_test=v["bt"]["mae"],couverture80_test=v["bt"]["cov"]) for v in M.values()]).to_csv(os.path.join(OUT,"classement.csv"),sep=";",index=False,encoding="utf-8-sig")
rows6=[];rows5=[]
for k,v in M.items():
    for i,t in enumerate(v["f6"]["t"]): rows6.append(dict(produit=k,semaine=t,p10=v["f6"]["q"][0][i],p25=v["f6"]["q"][1][i],mediane=v["f6"]["q"][2][i],p75=v["f6"]["q"][3][i],p90=v["f6"]["q"][4][i]))
    for i,t in enumerate(v["f5"]["t"]): rows5.append(dict(produit=k,mois=t,p10=v["f5"]["q"][0][i],p25=v["f5"]["q"][1][i],mediane=v["f5"]["q"][2][i],p75=v["f5"]["q"][3][i],p90=v["f5"]["q"][4][i]))
pd.DataFrame(rows6).to_csv(os.path.join(OUT,"previsions_6_mois.csv"),sep=";",index=False,encoding="utf-8-sig")
pd.DataFrame(rows5).to_csv(os.path.join(OUT,"projections_5_ans.csv"),sep=";",index=False,encoding="utf-8-sig")
print("OK : outputs/ mis a jour")
import sys; sys.path.insert(0, BASE)
import rapport
print("PDF :", rapport.generer(M, OUT))
fiches = rapport.generer_fiches(M, OUT)
print(f"Fiches produit : {len(fiches)} PDF dans outputs/fiches_produits/")
