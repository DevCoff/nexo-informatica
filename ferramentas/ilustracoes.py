from pathlib import Path
def rect(x,y,w,h,r=4,c='url(#a)'):
 return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}"/>'
def circle(x,y,r,c='url(#a)'):
 return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>'
def path(s,w,c):
 return f'<path d="{s}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round"/>'
def save(n,b):
 Path('public/img/'+n+'.svg').write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 210">
<defs>
<linearGradient id="a" x2="0.85" y2="1"><stop stop-color="#677d95"/><stop offset=".37" stop-color="#27384d"/><stop offset=".77" stop-color="#101b30"/><stop offset="1" stop-color="#42566d"/></linearGradient>
<linearGradient id="b"><stop stop-color="#091421"/><stop offset=".44" stop-color="#54697d"/><stop offset=".7" stop-color="#192735"/><stop offset="1" stop-color="#080e19"/></linearGradient>
<linearGradient id="m" x2=".7" y2="1"><stop stop-color="#8bffe0"/><stop offset=".55" stop-color="#009e9d"/><stop offset="1" stop-color="#213566"/></linearGradient>
<filter id="s" x="-80%" y="-100%" width="260%" height="300%"><feGaussianBlur stdDeviation="5"/></filter></defs>
<ellipse cx="130" cy="185" rx="77" ry="6" fill="#173249" opacity=".16" filter="url(#s)"/>{b}</svg>''')
a='url(#a)';b='url(#b)';m='url(#m)';k='#0a1625';g='#71f3d3'
head=path('M52 130 Q26 14 130 14 Q234 14 208 130',16,b)+path('M52 111 Q40 19 130 19 Q220 19 208 111',9,a)+path('M45 101 Q39 7 130 7 Q221 7 215 101',2,'#8197a8')
for flip in ['','translate(260) scale(-1 1)']:
 head+=f'<g transform="{flip}"><g transform="rotate(-14 65 149)">'+rect(46,77,19,56,8,b)+rect(55,99,47,97,22,b)+rect(65,102,36,91,18,a)+rect(33,105,43,85,21,k)+rect(32,106,41,82,20,a)+rect(34,111,30,70,15,b)+rect(35,115,26,63,13,a)+rect(43,140,4,15,2,g)+rect(50,146,4,9,2,g)+'</g></g>'
save('fone',head)
save('teclado','<g transform="rotate(-12 130 105)">'+rect(16,62,227,99,9,k)+rect(16,55,227,99,9)+''.join(rect(24+18*x,62+17*y,16,15,3,g if x==11 or x+y==0 else '#ccdae4') for x in range(12) for y in range(5))+rect(77,130,91,15,2,'#f8fcff')+'</g>')
save('mouse','<g transform="rotate(26 130 105)">'+rect(76,22,108,163,52,k)+rect(76,17,104,160,52)+path('M128 18V80M78 77Q130 91 178 77',3,k)+rect(121,36,14,34,7,b)+rect(127,41,2,20,1,g)+path('M118 132L128 143L138 132',3,g)+'</g>')
for t in ['monitor','note']:
 save(t,(rect(117,130,26,48,1,b)+rect(80,175,100,7) if t=='monitor' else rect(12,155,236,10,5,b))+rect(24,30,212,126,7,k)+rect(31,37,198,111,2,m)+path('M32 129Q140 42 228 68',2,g))
save('ssd',rect(55,40,150,130,10)+rect(71,64,118,65,6,k)+'<text x="97" y="107" font-size="32" fill="white" font-family="sans-serif">SSD</text>'+rect(85,154,72,14,2,'#d6a858'))
save('ram', '<g transform="rotate(-15 130 105)">'+rect(18,72,224,68,3,'#137562')+rect(22,131,216,10,0,'#deaf5a')+''.join(rect(26+i*26,84,21,37,1,k) for i in range(8))+'</g>')
save('chip',rect(56,32,148,148,7,'#075e5f')+rect(68,44,124,124,10,'#b1c0cc')+rect(73,49,114,114,8,'#dfe6e7')+'<text x="93" y="116" font-size="33" font-family="sans-serif">CPU</text>')
save('cooler',rect(50,25,160,160,12)+circle(130,105,74,k)+''.join(f'<path transform="rotate({i*45} 130 105)" d="M130 105Q70 61 125 36Q120 77 148 91Z" fill="{m}"/>' for i in range(8))+circle(130,105,24))
save('cabo',path('M51 59V109C51 206 211 200 211 102C211 0 84 26 84 101Q84 147 147 137',10,k)+rect(41,16,20,30,3,'#96a2ac')+rect(35,33,32,40)+rect(164,128,34,18,3,'#96a2ac')+rect(132,122,43,30))
save('hub',path('M103 92Q48 21 172 25',7,k)+rect(162,17,35,16)+rect(33,87,194,65,15)+''.join(rect(48+x*46,109,27,12,2,g) for x in range(4)))
save('pad', '<g transform="rotate(-9 130 105)">'+rect(19,44,222,126,12,m)+rect(19,40,222,126,12)+path('M177 151L222 100M193 151L225 116',4,g)+'</g>')
save('case',rect(31,41,198,134,18)+rect(37,46,186,124,14,b)+rect(39,48,182,120,14)+rect(40,90,180,4,2,k)+rect(53,90,9,23,3,g))
save('pc',rect(70,17,120,168,8)+rect(82,22,103,157,5,k)+circle(134,68,37,m)+circle(134,68,30)+circle(134,140,32,m)+circle(134,140,26))
save('router',path('M46 130L34 35M102 130V30M158 130V30M214 130L226 35',9,k)+rect(23,110,214,48,10)+''.join(circle(50+x*16,135,3,g) for x in range(5)))
save('printer',rect(63,26,134,86,3,'#ccd6dd')+rect(27,72,206,94,13)+rect(55,109,150,45,6,k)+rect(66,125,128,56,1,'#e3e9ee')+circle(207,90,5,g))
