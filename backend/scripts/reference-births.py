#!/usr/bin/env python3
"""Makes test/fixtures/reference-births.json:

    python3 scripts/reference-births.py test/fixtures/reference-births.json

Reference births, worked out without Swiss Ephemeris and without Node.
Sun and Moon: Meeus, Astronomical Algorithms, ch. 25 and 47. Ascendant: spherical trigonometry.
Lahiri: 23 deg 15' 00.658" on 21 March 1956 (Indian Calendar Reform Committee) with IAU 1976 precession.
Time zones: Python's zoneinfo."""
import json, sys
from math import *
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
R=radians
D=[0,2,2,0,0,0,2,2,2,2,0,1,0,2,0,0,4,0,4,2,2,1,1,2,2,4,2,0,2,2,1,2,0,0,2,2,2,4,0,3,2,4,0,2,2,2,4,0,4,1,2,0,1,3,4,2,0,1,2,2]
M=[0,0,0,0,1,0,0,-1,0,-1,1,0,1,0,0,0,0,0,0,1,1,0,1,-1,0,0,0,1,0,-1,0,-2,1,2,-2,0,0,-1,0,0,1,-1,2,2,1,-1,0,0,-1,0,1,0,1,0,0,-1,2,1,0,0]
P=[1,-1,0,2,0,0,-2,-1,1,0,-1,0,1,0,1,1,-1,3,-2,-1,0,-1,0,1,2,0,-3,-2,-1,-2,1,0,2,0,-1,1,0,-1,2,-1,1,-2,-1,-1,-2,0,1,4,0,-2,0,2,1,-2,-3,2,1,-1,3,-1]
F=[0,0,0,0,0,2,0,0,0,0,0,0,0,-2,2,-2,0,0,0,0,0,0,0,0,0,0,0,0,2,0,0,0,0,0,0,-2,2,0,2,0,0,0,0,0,0,-2,0,0,0,0,-2,-2,0,0,0,0,0,0,0,-2]
L=[6288774,1274027,658314,213618,-185116,-114332,58793,57066,53322,45758,-40923,-34720,-30383,15327,-12528,10980,10675,10034,8548,-7888,-6766,-5163,4987,4036,3994,3861,3665,-2689,-2602,2390,-2348,2236,-2120,-2069,2048,-1773,-1595,1215,-1110,-892,-810,759,-713,-700,691,596,549,537,520,-487,-399,-381,351,-340,330,327,-323,299,294,0]
def delta_t(y): # Espenak & Meeus
    t=y-1900
    if y<1920: return -2.79+1.494119*t-0.0598939*t**2+0.0061966*t**3-0.000197*t**4
    if y<1941: t=y-1920; return 21.20+0.84493*t-0.076100*t**2+0.0020936*t**3
    if y<1961: t=y-1950; return 29.07+0.407*t-t*t/233+t**3/2547
    if y<1986: t=y-1975; return 45.45+1.067*t-t*t/260-t**3/718
    if y<2005: t=y-2000; return 63.86+0.3345*t-0.060374*t**2+0.0017275*t**3+0.000651814*t**4+0.00002373599*t**5
    t=y-2000; return 62.92+0.32217*t+0.005589*t*t
def base(utc):
    jd=utc.timestamp()/86400+2440587.5
    T=(jd+delta_t(utc.year+utc.timetuple().tm_yday/365)/86400-2451545)/36525
    om=125.04452-1934.136261*T; Ls=280.4665+36000.7698*T; Lm=218.3165+481267.8813*T
    dpsi=(-17.20*sin(R(om))-1.32*sin(R(2*Ls))-0.23*sin(R(2*Lm))+0.21*sin(R(2*om)))/3600
    deps=(9.20*cos(R(om))+0.57*cos(R(2*Ls))+0.10*cos(R(2*Lm))-0.09*cos(R(2*om)))/3600
    return jd,T,dpsi,23.4392911-0.0130042*T+deps
def moon(T,dpsi):
    Lp=218.3164477+481267.88123421*T-0.0015786*T*T+T**3/538841
    d=297.8501921+445267.1114034*T-0.0018819*T*T+T**3/545868; m=357.5291092+35999.0502909*T-0.0001536*T*T
    mp=134.9633964+477198.8675055*T+0.0087414*T*T+T**3/69699; f=93.2720950+483202.0175233*T-0.0036539*T*T
    E=1-0.002516*T-0.0000074*T*T
    s=sum(l*E**abs(b)*sin(R(a*d+b*m+c*mp+g*f)) for a,b,c,g,l in zip(D,M,P,F,L))
    s+=3958*sin(R(119.75+131.849*T))+1962*sin(R(Lp-f))+318*sin(R(53.09+479264.290*T))
    return (Lp+s/1e6+dpsi)%360
def sun(T,dpsi):
    L0=280.46646+36000.76983*T+0.0003032*T*T; m=R(357.52911+35999.05029*T-0.0001537*T*T)
    C=(1.914602-0.004817*T)*sin(m)+(0.019993-0.000101*T)*sin(2*m)+0.000289*sin(3*m)
    return (L0+C-0.00569+dpsi)%360
def ascendant(jd,dpsi,eps,lat,lon):
    t=(jd-2451545)/36525
    ramc=R((280.46061837+360.98564736629*(jd-2451545)+0.000387933*t*t+dpsi*cos(R(eps))+lon)%360)
    e=R(eps); return degrees(atan2(cos(ramc),-(sin(ramc)*cos(e)+tan(R(lat))*sin(e))))%360
def lahiri(T,dpsi):
    p=lambda t:(5029.0966*t+1.11113*t*t-0.000006*t**3)/3600
    return 23+15/60+0.658/3600+p(T)-p((2435553.5-2451545)/36525)+dpsi # true value of that day is the one with nutation, see main
NAK='Ashwini,Bharani,Krittika,Rohini,Mrigashira,Ardra,Punarvasu,Pushya,Ashlesha,Magha,Purva Phalguni,Uttara Phalguni,Hasta,Chitra,Swati,Vishakha,Anuradha,Jyeshtha,Mula,Purva Ashadha,Uttara Ashadha,Shravana,Dhanishta,Shatabhisha,Purva Bhadrapada,Uttara Bhadrapada,Revati'.split(',')
LORDS=[('Ketu',7),('Venus',20),('Sun',6),('Moon',10),('Mars',7),('Rahu',18),('Jupiter',16),('Saturn',19),('Mercury',17)]
SIGNS='Mesha,Vrishabha,Mithuna,Karka,Simha,Kanya,Tula,Vrishchika,Dhanu,Makara,Kumbha,Meena'.split(',')
BIRTHS=[l.split('|') for l in '''Independence of India|1947-08-15T00:00|28.6139|77.2090|Asia/Kolkata
Delhi, noon|1990-01-01T12:00|28.6139|77.2090|Asia/Kolkata
Delhi, just before midnight|1985-07-19T23:58|28.6139|77.2090|Asia/Kolkata
Delhi, just after midnight|1985-07-20T00:03|28.6139|77.2090|Asia/Kolkata
Allahabad, war time|1942-10-11T16:00|25.4358|81.8463|Asia/Kolkata
Mumbai, war time|1944-02-29T05:15|19.0728|72.8826|Asia/Kolkata
Kolkata, first week of war time|1941-10-03T21:40|22.5626|88.3630|Asia/Kolkata
Chennai, 1930s|1931-10-15T01:15|13.0878|80.2785|Asia/Kolkata
Porbandar, 1909|1909-04-12T07:12|21.6422|69.6093|Asia/Kolkata
Srinagar|1969-12-22T03:33|34.0857|74.8056|Asia/Kolkata
Kanyakumari|2001-04-14T18:20|8.0883|77.5385|Asia/Kolkata
Lahore, before partition|1935-06-21T04:45|31.5580|74.3507|Asia/Karachi
Kathmandu, +5:30 until 1986|1980-09-09T09:09|27.7017|85.3206|Asia/Kathmandu
Kathmandu, +5:45|1992-02-29T14:30|27.7017|85.3206|Asia/Kathmandu
Colombo, +6:30|1996-07-01T06:06|6.9355|79.8487|Asia/Colombo
New York, summer time|1988-06-15T19:25|40.7143|-74.0060|America/New_York
New York, energy crisis|1974-01-20T08:00|40.7143|-74.0060|America/New_York
Honolulu|1961-08-04T19:24|21.3069|-157.8583|Pacific/Honolulu
London, double summer time|1944-06-06T06:30|51.5085|-0.1257|Europe/London
London, British Standard Time|1970-01-15T22:10|51.5085|-0.1257|Europe/London
Sydney, southern summer|1999-12-31T23:59|-33.8679|151.2073|Australia/Sydney
Reykjavik, far north|1977-03-03T13:13|64.1355|-21.8954|Atlantic/Reykjavik
Singapore, +7:30|1975-05-05T05:05|1.2897|103.8501|Asia/Singapore
Dubai|2015-10-28T10:28|25.0773|55.3093|Asia/Dubai
Buenos Aires|1952-11-11T11:11|-34.6132|-58.3772|America/Argentina/Buenos_Aires
Moscow, permanent summer time|2012-12-12T12:12|55.7522|37.6156|Europe/Moscow'''.split('\n')]
def main():
    # The committee's figure is a true value: it holds the nutation of that day.
    _,T0,n0,_=base(datetime(1956,3,20,18,30,tzinfo=timezone.utc))
    out=[]
    for name,when,lat,lon,zone in BIRTHS:
        lat,lon=float(lat),float(lon); y=int(when[:4])
        local=datetime.fromisoformat(when).replace(tzinfo=ZoneInfo(zone)); utc=local.astimezone(timezone.utc)
        jd,T,dpsi,eps=base(utc); ay=lahiri(T,dpsi)-n0
        m=(moon(T,dpsi)-ay)%360; a=(ascendant(jd,dpsi,eps,lat,lon)-ay)%360; s=(sun(T,dpsi)-ay)%360
        n=m/(360/27); i=int(n); lord,years=LORDS[i%9]
        first=utc+timedelta(days=years*365.25*(1-(n-i))); nxt=first+timedelta(days=LORDS[(i+1)%9][1]*365.25)
        out.append(dict(name=name,year=y,month=int(when[5:7]),day=int(when[8:10]),hour=int(when[11:13]),minute=int(when[14:16]),latitude=lat,longitude=lon,timeZone=zone,
          expected=dict(utc=utc.strftime('%Y-%m-%dT%H:%M:%SZ'),ayanamsa=round(ay,4),ascendant=round(a,3),ascendantSign=SIGNS[int(a//30)],sun=round(s,3),moon=round(m,3),moonSign=SIGNS[int(m//30)],nakshatra=NAK[i],pada=int((n-i)*4)+1,firstDasha=lord,firstDashaEnds=first.strftime('%Y-%m-%d'),secondDashaEnds=nxt.strftime('%Y-%m-%d'))))
    json.dump(out,open(sys.argv[1],'w'),indent=1,ensure_ascii=False)
    for o in out: e=o['expected']; print(f"{o['name'][:32]:33}{e['utc']} ay {e['ayanamsa']:.4f} asc {e['ascendant']:8.3f} {e['ascendantSign']:10} moon {e['moon']:8.3f} {e['nakshatra']} {e['pada']} {e['firstDasha']} {e['firstDashaEnds']}")
main()
