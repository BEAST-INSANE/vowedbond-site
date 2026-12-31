"""Render illustrative, synthetic-data Vowed Bond dashboard showcases.

Requires Python 3, Pillow and ffmpeg with libx264. No account, API key or network
access is used. The layouts follow Dashboard.jsx; these are illustrations, not
recordings of a live account. Usage: python scripts/render-dashboard-showcase.py
"""
import argparse
import functools
import math
import os
from pathlib import Path
import subprocess
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public"
REG = "/usr/share/fonts/truetype/artifacts/manrope/Manrope_400Regular.ttf"
BOLD = "/usr/share/fonts/truetype/artifacts/manrope/Manrope_700Bold.ttf"
FALLBACK = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BG = "#080f1d"
PANEL = "#111b2a"
BORDER = "#263344"
MUTED = "#9baabd"
DIM = "#718096"
WHITE = "#f2f6fa"
GREEN = "#34d399"
CYAN = "#67d9f3"
YELLOW = "#fbbf24"
VIOLET = "#c4b5fd"

@functools.lru_cache(maxsize=160)
def font(size, bold=False):
    path = os.environ.get("VB_FONT_BOLD" if bold else "VB_FONT_REGULAR", BOLD if bold else REG)
    return ImageFont.truetype(path if Path(path).exists() else FALLBACK, max(1, round(size)))

class Canvas:
    def __init__(self, w, h, scale):
        self.w, self.h, self.s = w, h, scale
        self.im = Image.new("RGB", (round(w*scale), round(h*scale)), BG)
        self.d = ImageDraw.Draw(self.im)
        # Quiet gradient, matching the dashboard's dark backdrop.
        for y in range(self.im.height):
            t = y / self.im.height
            self.d.line((0, y, self.im.width, y), fill=(8+int(3*t), 15+int(5*t), 29+int(5*t)))
    def box(self, x, y, w, h, fill=PANEL, border=BORDER, r=16, width=1):
        s=self.s
        self.d.rounded_rectangle((round(x*s),round(y*s),round((x+w)*s),round((y+h)*s)),
            radius=round(r*s), fill=fill, outline=border, width=max(1,round(width*s)))
    def line(self, pts, fill=BORDER, width=1):
        self.d.line([(round(x*self.s),round(y*self.s)) for x,y in pts],fill=fill,width=max(1,round(width*self.s)),joint="curve")
    def dot(self,x,y,r,fill):
        s=self.s; self.d.ellipse(((x-r)*s,(y-r)*s,(x+r)*s,(y+r)*s),fill=fill)
    def txt(self,x,y,text,size=14,fill=WHITE,bold=False):
        self.d.text((round(x*self.s),round(y*self.s)),str(text),font=font(round(size*self.s),bold),fill=fill,anchor="lt")
    def wrap(self,x,y,text,width,size=14,fill=MUTED,bold=False,leading=1.45):
        f=font(round(size*self.s),bold); lines=[]; cur=""
        for word in text.split():
            trial=(cur+" "+word).strip()
            if cur and f.getlength(trial)>width*self.s: lines.append(cur);cur=word
            else: cur=trial
        if cur: lines.append(cur)
        for i,line in enumerate(lines): self.txt(x,y+i*size*leading,line,size,fill,bold)
        return y+len(lines)*size*leading
    def pill(self,x,y,label,accent=GREEN,w=None):
        if w is None: w=font(round(12*self.s),True).getlength(label)/self.s+22
        self.box(x,y,w,27,"#102b2d" if accent==GREEN else "#18273a",accent,13)
        self.txt(x+10,y+7,label,12,accent,True)
        return w
    def icon(self,x,y,kind,color=MUTED):
        paths={
          "Dashboard":[[(2,10),(10,3),(18,10)],[(5,9),(5,18),(15,18),(15,9)],[(9,18),(9,13),(12,13),(12,18)]],
          "Conversations":[[(3,4),(17,4),(18,6),(18,13),(15,16),(9,16),(5,19),(5,16),(2,14),(2,6),(3,4)]],
          "Leads":[[(10,2),(17,5),(19,10),(16,17),(10,19),(3,16),(1,10),(4,4),(10,2)],[(10,6),(14,10),(10,14),(6,10),(10,6)]],
          "Knowledge Base":[[(2,4),(9,5),(10,7),(11,5),(18,4),(18,16),(12,17),(10,19),(8,17),(2,16),(2,4)],[(10,7),(10,18)]],
          "Settings":[[(10,2),(13,5),(17,5),(18,9),(16,12),(17,16),(13,18),(10,16),(6,18),(3,15),(4,11),(2,8),(5,5),(8,5),(10,2)],[(8,8),(12,8),(13,11),(10,13),(7,11),(8,8)]]}
        for path in paths[kind]: self.line([(x+a,y+b) for a,b in path],color,1.7)
    def logo(self,x,y,w):
        im=Image.open(OUT/"logo.png").convert("RGBA"); im=im.crop(im.getbbox())
        h=w*im.height/im.width; im=im.resize((round(w*self.s),round(h*self.s)),Image.Resampling.LANCZOS)
        self.im.paste(im,(round(x*self.s),round(y*self.s)),im)

NAV=["Dashboard","Conversations","Leads","Knowledge Base","Settings"]
SCENES=[
 ("Dashboard","Live overview","See support activity and AI performance in one place."),
 ("Conversations","Conversation review","Review customer chats and human handoffs."),
 ("Leads","Lead tracking","Find high-interest customers for follow-up."),
 ("Knowledge Base","AI groups similar questions","Different wording, one pending topic."),
 ("Knowledge Base","Teach with short notes","AI drafts an answer for you to review."),
 ("Knowledge Base","Approve the answer","Approved answers can be reused for matching questions."),
]

def shell(c, page, mobile):
    if not mobile:
        c.box(0,0,252,720,"#0d1727","#202c3d",0)
        c.logo(36,32,180)
        c.line([(0,91),(252,91)])
        for i,n in enumerate(NAV):
            y=111+i*54; active=n==page
            c.box(15,y,222,45,"#102b2d" if active else "#111b2a","#1c5149" if active else BORDER,14)
            c.icon(29,y+13,n,GREEN if active else MUTED)
            c.txt(58,y+13,n,15,GREEN if active else "#cbd5e1",active)
        c.box(16,629,220,64,"#111b2a",BORDER,16)
        c.txt(29,642,"Ask Vowed Bond",14,WHITE,True);c.txt(29,664,"Coming soon",12,MUTED)
        c.txt(280,27,page,30,WHITE,True)
        subtitles={"Dashboard":"Overview of your AI support system","Conversations":"Review chats and manage support",
          "Leads":"Track interested customers and captured contacts","Knowledge Base":"Review topics learned from real conversations"}
        c.txt(281,66,subtitles.get(page,""),14,MUTED)
        c.pill(1010,32,"Demo",CYAN,65);c.pill(1085,32,"System Live",GREEN,112)
        c.box(1206,29,45,36,"#142032",BORDER,12);c.txt(1218,38,"●",14,CYAN)
        c.line([(280,91),(1253,91)])
    else:
        c.box(14,18,41,40,"#142032",BORDER,13)
        for d in (0,6,12): c.line([(25,31+d),(43,31+d)],MUTED,2)
        c.txt(68,19,page,23,WHITE,True)
        c.txt(69,47,"Vowed Bond Support Center",11,MUTED)
        c.line([(14,71),(346,71)])
def chart(c,x,y,w,h,mobile=False):
    c.box(x,y,w,h,"#101a29",BORDER,20)
    c.txt(x+16,y+16,"Conversation Analytics",17 if mobile else 20,WHITE,True)
    c.txt(x+16,y+43,"New and resolved conversations",12 if mobile else 14,MUTED)
    top=y+82; bottom=y+h-34; left=x+16; right=x+w-16
    for j in range(4):
        yy=top+(bottom-top)*j/3;c.line([(left,yy),(right,yy)],"#263344")
    seqs=[([.18,.37,.32,.60,.51,.78,.68],CYAN),([.10,.23,.20,.43,.37,.56,.48],GREEN),([.04,.10,.08,.15,.10,.21,.13],YELLOW)]
    for vals,color in seqs:
        pts=[(left+(right-left)*i/(len(vals)-1),bottom-v*(bottom-top)) for i,v in enumerate(vals)]
        c.line(pts,color,2 if mobile else 3)
    for i,day in enumerate(("M","T","W","T","F","S","S") if mobile else ("Mon","Tue","Wed","Thu","Fri","Sat","Sun")):
        c.txt(left+(right-left)*i/6-3,bottom+10,day,10,DIM)
def overview(c,m):
    if m:
        c.txt(16,88,"DASHBOARD",11,GREEN,True);c.txt(16,106,"Good afternoon",25,WHITE,True)
        c.txt(16,139,"Your AI assistant is running smoothly.",12,MUTED)
        for i,(label,value,col,note) in enumerate([("Conversations","124",CYAN,"↑ 18% vs previous period"),("Active Chats","8",GREEN,"2 waiting for human")]):
            y=163+i*76;c.box(16,y,328,67,PANEL,BORDER,16);c.txt(30,y+10,label,12,MUTED);c.txt(30,y+29,value,24,WHITE,True);c.dot(322,y+17,3,col)
            c.txt(95,y+37,note,10,DIM)
        chart(c,16,320,328,268,True)
    else:
        c.txt(280,112,"DASHBOARD",12,GREEN,True);c.txt(280,132,"Good afternoon, Alex",35,WHITE,True)
        c.txt(281,180,"2 conversations need your attention.",15,MUTED)
        c.box(1082,135,170,39,GREEN,GREEN,13);c.txt(1098,146,"Open Conversations",13,"#06251f",True)
        stats=[("Conversations","124",CYAN,"↑ 18% vs previous period"),("Active Chats","8",GREEN,"2 waiting for human"),
            ("Leads","17",VIOLET,"High + medium interest"),("AI Resolution","82%",YELLOW,"102 resolved by AI")]
        for i,(label,value,col,note) in enumerate(stats):
            x=280+i*244;c.box(x,213,232,96,PANEL,BORDER,18);c.txt(x+15,226,label,13,MUTED);c.dot(x+212,232,3,col)
            c.txt(x+15,247,value,27,WHITE,True);c.txt(x+15,283,note,11,DIM)
        chart(c,280,328,625,235)
        c.box(921,328,331,235,PANEL,BORDER,20);c.txt(939,346,"Attention Required",20,WHITE,True)
        c.txt(939,374,"Things worth checking right now",12,MUTED)
        for i,(n,t,col) in enumerate([("2","Human requests",YELLOW),("3","Topics to review",CYAN)]):
            yy=404+i*55;c.box(939,yy,294,44,"#172437",BORDER,13);c.txt(953,yy+9,n,19,col,True);c.txt(985,yy+13,t,14,WHITE)
        c.box(280,580,972,77,PANEL,BORDER,18);c.txt(298,594,"Recent Conversations",18,WHITE,True)
        c.txt(298,623,"Maya Patel  ·  What are your prices?",13,MUTED)

def conversations(c,m):
    if m:
        c.box(15,86,330,513,PANEL,BORDER,18)
        c.txt(28,103,"Maya Patel",20,WHITE,True);c.pill(28,133,"AI Active",CYAN)
        c.line([(28,171),(332,171)])
        c.box(75,194,248,60,"#10b981","#10b981",16);c.wrap(87,207,"What does a chatbot cost?",220,14,"#05231c",False)
        c.box(28,272,270,100,"#243247",BORDER,16);c.wrap(40,285,"Pricing depends on your project scope and the integrations you need.",245,14,WHITE)
        c.box(28,397,304,44,"#102b2d","#285d51",14);c.txt(42,411,"AI Summary",15,GREEN,True)
        c.txt(28,465,"Conversation details",14,MUTED,True);c.txt(28,490,"2 messages  ·  High interest",13,MUTED)
    else:
        c.box(280,112,320,526,PANEL,BORDER,20);c.txt(297,129,"Conversations",20,WHITE,True)
        c.box(296,163,288,35,"#0c1524",BORDER,11);c.txt(308,173,"Search conversations...",12,DIM)
        for i,(name,sub) in enumerate([("Maya Patel","What does a chatbot cost?"),("Jordan Lee","Could I speak to a person?"),("Sara Khan","Thanks for the details!")]):
            y=213+i*85;c.box(296,y,288,74,"#102b2d" if i==0 else "#142032","#285d51" if i==0 else BORDER,14)
            c.dot(316,y+23,12,"#234c48");c.txt(311,y+15,name[0],13,GREEN,True)
            c.txt(336,y+10,name,15,WHITE,True);c.txt(336,y+34,sub,11,MUTED)
        c.box(614,112,638,526,PANEL,BORDER,20);c.txt(635,130,"Maya Patel",22,WHITE,True)
        c.pill(635,163,"AI Active",CYAN);c.pill(720,163,"High Lead",GREEN)
        c.box(1090,130,139,36,"#102b2d","#285d51",12);c.txt(1108,140,"AI Summary",13,GREEN,True)
        c.line([(635,205),(1230,205)])
        c.box(847,228,360,58,"#10b981","#10b981",18);c.txt(864,247,"What does a chatbot cost?",15,"#05231c")
        c.box(635,306,435,87,"#243247",BORDER,18);c.wrap(651,320,"Pricing depends on your project scope and the integrations you need.",403,15,WHITE)
        c.box(635,568,590,42,"#0c1524",BORDER,12);c.txt(650,580,"Reply to customer...",13,DIM)

def leads(c,m):
    x=16 if m else 280; y=89 if m else 113; w=328 if m else 972
    c.box(x,y,w,478 if m else 470,PANEL,BORDER,20);c.txt(x+16,y+18,"Lead Filters",18,WHITE,True)
    c.txt(x+16,y+44,"Prioritize the most promising leads",12 if m else 14,MUTED)
    c.pill(x+16,y+70,"All Leads",GREEN,76)
    c.pill(x+100,y+70,"High Interest",CYAN,97)
    cards=[("Maya Patel","High interest","Asked about pricing and integrations."),
           ("Jordan Lee","High interest","Requested a conversation with support."),
           ("Sara Khan","Medium interest","Asked about service availability.")]
    for i,(name,interest,desc) in enumerate(cards[:3 if m else 2]):
        xx=x+16 if m else x+16+i*469; yy=y+111+i*105 if m else y+119
        ww=w-32 if m else 450
        c.box(xx,yy,ww,93 if m else 159,"#152132",BORDER,16)
        c.txt(xx+13,yy+13,name,16 if m else 21,WHITE,True)
        c.txt(xx+13,yy+38,interest,12,GREEN,True)
        c.wrap(xx+13,yy+58,desc,ww-26,12 if m else 15,MUTED)
    if not m:
        c.txt(x+16,y+315,"Lead details come from conversation activity.",15,MUTED)

def knowledge(c,m,stage,drafted=True):
    x=16 if m else 280; y=89 if m else 113; w=328 if m else 972
    if m:
        c.box(x,y,w,510,PANEL,BORDER,20);c.txt(x+14,y+15,"AI Knowledge Base",18,WHITE,True)
        c.wrap(x+14,y+43,"Similar questions are grouped automatically.",w-28,12,MUTED)
        ty=y+88
    else:
        c.box(x,y,w,510,PANEL,BORDER,20);c.txt(x+19,y+18,"AI Knowledge Base",22,WHITE,True)
        c.txt(x+19,y+50,"Similar customer questions are grouped automatically.",15,MUTED)
        ty=y+88
    for i,(label,active,ww) in enumerate([("Approved",stage==5,85),("Pending",stage!=5,78),("Disabled",False,78)]):
        off=[0,91,175][i];c.box(x+15+off,ty,ww,28,GREEN if active else "#152132",GREEN if active else BORDER,13)
        c.txt(x+24+off,ty+7,label,11,"#06251f" if active else MUTED,True)
    cy=ty+45
    if stage==4:
        c.txt(x+17,cy,"Teach AI",19,WHITE,True)
        fields=[("Question","How much does a chatbot cost?"),("Category","Pricing"),("Your short notes","Depends on scope and integrations.")]
        if m:
            yy=cy+30
            for label,value in fields:
                c.txt(x+17,yy,label,12,MUTED,True);c.box(x+17,yy+17,w-34,36,"#0b1523",BORDER,9)
                c.txt(x+25,yy+27,value,12,WHITE);yy+=61
            c.box(x+17,yy,w-34,33,"#123c34",GREEN,11);c.txt(x+28,yy+9,"Draft answer with AI",13,GREEN,True)
            c.txt(x+17,yy+45,"Answer draft",12,MUTED,True)
            c.wrap(x+17,yy+63,"Pricing depends on your project scope and the integrations you need." if drafted else "Your draft will appear here.",w-34,12,WHITE if drafted else DIM)
        else:
            for i,(label,value) in enumerate(fields):
                yy=cy+38+i*57;c.txt(x+19,yy,label,13,MUTED,True);c.box(x+19,yy+19,470,32,"#0b1523",BORDER,9);c.txt(x+28,yy+27,value,13,WHITE)
            c.box(x+511,cy+40,433,180,"#102b2d","#285d51",16)
            c.txt(x+527,cy+55,"Answer draft",15,GREEN,True)
            c.wrap(x+527,cy+83,"Pricing depends on your project scope and the integrations you need. Tell us what you have in mind and we can estimate the cost." if drafted else "Your draft will appear after you select Draft answer with AI.",398,15,WHITE if drafted else DIM)
            c.box(x+19,cy+220,200,34,"#123c34",GREEN,11);c.txt(x+30,cy+229,"Draft answer with AI",13,GREEN,True)
            c.box(x+511,cy+235,165,34,GREEN,GREEN,11);c.txt(x+524,cy+244,"Save for review",13,"#06251f",True)
    else:
        c.txt(x+17,cy,"Pricing",14,GREEN,True)
        cy+=25;c.box(x+15,cy,w-30,205 if m else 196,"#152132",BORDER,16)
        c.txt(x+28,cy+13,"APPROVED" if stage==5 else "PENDING · 3 QUESTIONS",10,GREEN if stage==5 else CYAN,True)
        c.wrap(x+28,cy+34,"How much does a chatbot cost?",w-58,16 if m else 20,WHITE,True)
        if stage==5:
            c.wrap(x+28,cy+83,"Pricing depends on your project scope and the integrations you need.",w-58 if m else 780,13 if m else 15,MUTED)
            c.pill(x+28,cy+150,"Approved",GREEN,86)
        else:
            c.txt(x+28,cy+82,"Similar questions",13,MUTED,True)
            c.txt(x+31,cy+107,"•  What are your prices?",12 if m else 15,WHITE)
            c.txt(x+31,cy+129,"•  How much do you charge?",12 if m else 15,WHITE)
            c.box(x+28,cy+157,89,29,"#123c34","#285d51",10);c.txt(x+39,cy+164,"Teach AI",13,GREEN,True)
def scene(index,mobile,drafted=True):
    c=Canvas(360 if mobile else 1280,720,3 if mobile else 1.5)
    page,title,caption=SCENES[index];shell(c,page,mobile)
    if index==0: overview(c,mobile)
    elif index==1: conversations(c,mobile)
    elif index==2: leads(c,mobile)
    else: knowledge(c,mobile,index,drafted)
    # An unobtrusive demo caption, separate from the simulated dashboard UI.
    if mobile:
        c.box(9,625,342,85,"#0b2130","#245367",15)
        c.txt(22,636,"ILLUSTRATED DEMO  /  "+str(index+1)+" OF 6",10,CYAN,True)
        c.txt(22,653,title,16,WHITE,True)
        c.wrap(22,677,caption,316,11,MUTED)
    else:
        c.box(280,665,972,47,"#0b2130","#245367",13)
        c.txt(295,677,"ILLUSTRATED DEMO",10,CYAN,True);c.txt(422,675,title,16,WHITE,True)
        c.txt(422,695,caption,11,MUTED)
        c.txt(1195,681,str(index+1)+" / 6",12,CYAN,True)
    return c.im

TARGETS_DESKTOP=[(1118,153),(416,183),(105,210),(112,265),(835,388),(112,265)]
TARGETS_MOBILE=[(37,38),(115,146),(37,38),(37,38),(182,433),(37,38)]
def overlay_cursor(im,scale,pos,progress,mobile):
    d=ImageDraw.Draw(im); x,y=pos[0]*scale,pos[1]*scale
    if mobile:
        r=(8+8*math.sin(math.pi*min(1,progress*3)))*scale
        d.ellipse((x-r,y-r,x+r,y+r),outline=CYAN,width=max(2,round(2*scale)))
    else:
        # A small cursor makes the navigational movement readable without obscuring text.
        pts=[(x,y),(x+4*scale,y+22*scale),(x+9*scale,y+15*scale),(x+15*scale,y+21*scale),
             (x+19*scale,y+17*scale),(x+12*scale,y+11*scale),(x+20*scale,y+9*scale)]
        d.polygon(pts,fill="#e7f9ff",outline="#10243a")
def render(mobile,fps,seconds):
    name="mobile" if mobile else "desktop"; scale=3 if mobile else 1.5
    scenes=[scene(i,mobile) for i in range(6)]
    undrafted=scene(4,mobile,False)
    size=scenes[0].size
    scenes[0].save(OUT/("dashboard-demo-"+name+"-poster.jpg"),quality=94)
    target=OUT/("dashboard-demo-"+name+".mp4")
    cmd=["ffmpeg","-hide_banner","-loglevel","error","-y","-f","rawvideo","-pixel_format","rgb24",
      "-video_size",f"{size[0]}x{size[1]}","-framerate",str(fps),"-i","-","-an","-vf","fps=24",
      "-c:v","libx264","-preset","veryfast","-crf","21","-threads","4","-pix_fmt","yuv420p","-movflags","+faststart",str(target)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    targets=TARGETS_MOBILE if mobile else TARGETS_DESKTOP
    try:
        for i,base in enumerate(scenes):
            previous=scenes[(i-1)%len(scenes)];a=targets[(i-1)%len(targets)];b=targets[i]
            print(f"{name}: scene {i+1}/6",flush=True)
            for frame in range(round(fps*seconds)):
                t=frame/fps
                # Brief crossfade at a section change, then a pointer/tap cue.
                blend=min(1,t/.28) if i else 1
                current=undrafted if i==4 and t<seconds*.52 else base
                im=Image.blend(previous,current,blend) if blend<1 else current.copy()
                if .35<t<1.65:
                    u=max(0,min(1,(t-.35)/.85));u=u*u*(3-2*u)
                    pos=(a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u)
                    if not mobile or t>1.12: overlay_cursor(im,scale,pos,max(0,(t-1.12)/.53),mobile)
                p.stdin.write(im.tobytes())
        p.stdin.close()
        if p.wait()!=0: raise RuntimeError("ffmpeg failed")
    finally:
        if p.poll() is None: p.kill()
    print(f"Wrote {target.name}",flush=True)
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--view",choices=["desktop","mobile","both"],default="both")
    ap.add_argument("--fps",type=int,default=12);ap.add_argument("--seconds",type=float,default=5)
    args=ap.parse_args()
    if args.fps<1 or args.seconds<2: ap.error("fps must be positive and seconds at least 2")
    for mobile in ([False,True] if args.view=="both" else [args.view=="mobile"]): render(mobile,args.fps,args.seconds)
