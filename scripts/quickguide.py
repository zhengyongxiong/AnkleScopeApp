"""Local companion handout. Uses real browser captures from tests/e2e.mjs."""
from pathlib import Path
from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics as fonts
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
import json,sys,subprocess
base=Path(__file__).resolve().parents[1]
qa=Path(sys.argv[1])
out=Path(sys.argv[2])
subprocess.run(['node','--input-type=module','-e',"""import qr from 'qrcode-generator';import {writeFileSync} from 'node:fs';
const m=qr(0,'M');m.addData('http://localhost:8787/');m.make();const n=m.getModuleCount();
writeFileSync(process.argv[1],JSON.stringify(Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>+m.isDark(i,j)))));""",str(qa/'entry.json')],cwd=base,check=True)
qr=json.loads((qa/'entry.json').read_text())
for k,f in dict(c='STHeiti Light.ttc',h='STHeiti Medium.ttc',r='Supplemental/Arial.ttf',e='Supplemental/Arial Bold.ttf',b='Supplemental/Arial Bold Italic.ttf',d='Supplemental/DIN Alternate Bold.ttf').items():
 fonts.registerFont(TTFont(k,'/System/Library/Fonts/'+f,subfontIndex=0))
W,H=A4
doc=Canvas(str(out),pagesize=A4,pageCompression=1)
doc.setTitle("AnkleScope R4 | 安卓连接速查 / Android quick start")
doc.setAuthor('AnkleScope R4')
ink='#151920';muted='#4e5766';rule='#d5dbe4';red='#e2001b'
def text(x,y,s,font='r',size=10,col=ink,align='left',maxw=None,href=None):
    doc.setFillColor(HexColor(col));doc.setFont(font,size)
    width=fonts.stringWidth(s,font,size)
    if maxw and width>maxw:print('width',round(width,2),'/',maxw,s)
    if align=='right':x-=width
    if align=='center':x-=width/2
    doc.drawString(x,H-y,s)
    if href:doc.linkURL(href,(x,H-y-2,x+width,H-y+size+1),relative=0,thickness=0)
    return x+width
def line(x,y,w,color=rule,thick=.65):
    doc.setStrokeColor(HexColor(color));doc.setLineWidth(thick);doc.line(x,H-y,x+w,H-y)
def figure(name,x,y,w):
    a=ImageReader(str(qa/name));iw,ih=a.getSize();h=w*ih/iw
    doc.drawImage(a,x,H-y-h,width=w,height=h,mask='auto')
    doc.setStrokeColor(HexColor(rule));doc.setLineWidth(.5);doc.rect(x,H-y-h,w,h,fill=0,stroke=1)
def code(x,y,w):
    step=w/(len(qr)+8)
    doc.setFillColor(HexColor(ink))
    for i,row in enumerate(qr):
        for j,v in enumerate(row):
            if v:doc.rect(x+(j+4)*step,H-y-(i+5)*step,step+.08,step+.08,fill=1,stroke=0)
for lang in ['zh','en']:
    en=lang=='en'
    t=lambda cn,eng: eng if en else cn
    b='e' if en else 'h';r='r' if en else 'c'
    right=W-34
    end=text(34,45,'AnkleScope','b',20.5)
    text(end+1,45,'//','b',23.5,red)
    text(right,43,'R4     /     ANDROID     +     BLE','e',9,muted,'right')
    line(34,60,W-68)
    text(34,100,t('把后跟训练同步到康复师工作台','Sync a session with your therapist'),b,25,maxw=530)
    text(34,124,t('本机联调版    /    Mac 提供服务，安卓手机通过蓝牙直连 ESP32。','Local setup    /    The Mac hosts the workspace. Android connects directly to the ESP32 over BLE.'),r,10.5,muted,maxw=530)
    figure('demo-'+lang+'.png',34,148,133)
    figure('console-'+lang+'.png',181,148,right-181)
    text(181,435,t('双端实录画面，图中为带有标记的模拟训练。','Actual app screens with labeled demo data.'),r,9,muted,maxw=377)
    line(34,453,W-68)
    tasks=[
    (t('在 Mac 启动服务','Start the server on the Mac'),
     t(['双击「启动踝界.command」，保持终端开启。','康复师在本机打开工作台，用 .private/therapist.txt 中的密钥登录。'],
       ['Run the start command or npm start from the app folder. Keep it open.',
        'Sign in to the workspace with the private key in .private/therapist.txt.'])),
    (t('连接安卓手机','Connect Android over USB'),
     t(['手机开启 USB 调试，用数据线连接并确认电脑授权。','在 Mac 的 Chrome 打开 chrome://inspect/#devices，点 Port forwarding。','左侧填 8787，右侧填 127.0.0.1:8787，启用后点 Done。'],
       ['Enable USB debugging, connect the phone and authorize this Mac.',
        'In Chrome on the Mac, open chrome://inspect/#devices and select Port forwarding.',
        'Forward port 8787 to 127.0.0.1:8787, enable forwarding and select Done.'])),
    (t('先确认共享，再开始训练','Confirm sharing before training'),
     t(['在工作台点「邀请训练者」，创建代号并取得 8 位邀请码。','手机 Chrome 扫右侧入口码，进入「我的」填码并确认共享。','也可扫工作台的一次性二维码。它会预填邀请码，仍需确认。'],
       ['Choose Invite participant in the workspace. Create an alias to get an 8-digit code.',
        'Open the app in Android Chrome. In Profile, enter the code and confirm sharing.',
        'The one-time workspace QR fills in the code but still requires your consent.'])),
    (t('选择设备并记录','Record a session'),
     t(['点「连接蓝牙」，选择 AS-R4，收到有效帧后点「开始训练」。','没有硬件可点「模拟体验」。录制时保持前台，点「结束」生成报告。','右上角可切换中英文。在 Chrome 菜单中可添加到主屏幕。'],
       ['Select Connect BLE, choose AS-R4 and start after valid data arrives.',
        'Without hardware, use Try demo. Stay in the foreground. Finish to save a report.',
        'Switch languages at top right. Use the Chrome menu to install on the home screen.']))]
    for num,((title,lines),y) in enumerate(zip(tasks,(481,550,633,716)),1):
        text(34,y,'0'+str(num),'d',15,red)
        text(60,y,title,b,13.2,maxw=355)
        for n,line1 in enumerate(lines):text(60,y+17+n*14.5,line1,r,9.25 if en else 9.4,muted,maxw=355)
    text(495,483,t('完成转发后扫码','Scan after forwarding'),b,10.2,ink,'center',130)
    code(435,493,120)
    text(495,628,'http://localhost:8787/','e',9.2,ink,'center',135,'http://localhost:8787/')
    text(495,644,t('此码只打开训练端','Opens the app only'),r,9.1,muted,'center',125)
    line(430,667,130)
    text(495,693,t('打开 Mac 工作台','Open Mac workspace'),b,10.4,red,'center',130,'http://127.0.0.1:8787/therapist?mode=clinic')
    text(495,714,t('打开 Mac 训练端','Open Mac training app'),b,10.4,red,'center',130,'http://127.0.0.1:8787/')
    text(495,735,t('Chrome 转发说明','Chrome USB guide'),b,10.4,red,'center',130,'https://developer.chrome.com/docs/devtools/remote-debugging/local-server')
    line(34,785,W-68)
    text(34,805,t('设备角度仅用于工程记录。原型尚未经过安卓真机与实物台架联合验证。','Engineering data only. Physical Android and ESP32 testing is still required.'),r,9.1,muted,maxw=418)
    text(right,805,t('中文    /    01','EN    /    02'),'e' if en else 'h',9.1,ink,'right')
    doc.showPage()
doc.save()
