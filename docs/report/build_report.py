"""Build the StrataLive academic report from the verified local project.

Run with the bundled Codex Python environment (reportlab and Pillow required).
"""

from __future__ import annotations

import os
import re
from pathlib import Path
import textwrap

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (
    BaseDocTemplate, Frame, Image, KeepTogether, PageBreak, PageTemplate,
    Paragraph, Preformatted, Spacer, Table, TableStyle, HRFlowable,
)
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Polygon


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output/pdf/StrataLive_Consolidated_Report_24BCE1072.pdf"
BLUE = colors.HexColor("#1F4E79")
PALE = colors.HexColor("#EAF2F8")
GRAY = colors.HexColor("#666666")
W, H = A4
CW = W - 108

ss = getSampleStyleSheet()
ss.add(ParagraphStyle(name="BodyX", fontName="Times-Roman", fontSize=10.7,
                      leading=14.3, spaceAfter=7, alignment=TA_JUSTIFY))
ss.add(ParagraphStyle(name="H1X", fontName="Times-Bold", fontSize=16, leading=20,
                      textColor=BLUE, spaceBefore=14, spaceAfter=4))
ss.add(ParagraphStyle(name="H2X", fontName="Times-Bold", fontSize=12.5, leading=16,
                      textColor=BLUE, spaceBefore=13, spaceAfter=5))
ss.add(ParagraphStyle(name="H3X", fontName="Times-Bold", fontSize=11.2, leading=14,
                      textColor=BLUE, spaceBefore=9, spaceAfter=4))
ss.add(ParagraphStyle(name="CaptionX", fontName="Times-Italic", fontSize=9.1,
                      leading=11, alignment=TA_CENTER, spaceBefore=3, spaceAfter=10))
ss.add(ParagraphStyle(name="CellX", fontName="Times-Roman", fontSize=8.7, leading=10.4))
ss.add(ParagraphStyle(name="CellHeadX", fontName="Times-Bold", fontSize=8.7,
                      leading=10.4, textColor=colors.white))
ss.add(ParagraphStyle(name="CellBoldX", fontName="Times-Bold", fontSize=8.7,
                      leading=10.4))
ss.add(ParagraphStyle(name="SmallX", fontName="Times-Roman", fontSize=9.1,
                      leading=11.3, spaceAfter=5))
ss.add(ParagraphStyle(name="CodeX", fontName="Courier", fontSize=7.25,
                      leading=9.1, leftIndent=7, spaceBefore=4, spaceAfter=7))
ss.add(ParagraphStyle(name="CoverTitleX", fontName="Times-Bold", fontSize=17,
                      leading=21, alignment=TA_CENTER))
ss.add(ParagraphStyle(name="CoverX", fontName="Times-Roman", fontSize=13,
                      leading=18, alignment=TA_CENTER))
ss.add(ParagraphStyle(name="CoverBoldX", fontName="Times-Bold", fontSize=14,
                      leading=18, alignment=TA_CENTER))
ss.add(ParagraphStyle(name="CoverSmallX", fontName="Times-Roman", fontSize=10.5,
                      leading=14, alignment=TA_CENTER))


def esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class Report(BaseDocTemplate):
    def __init__(self, filename):
        super().__init__(str(filename), pagesize=A4, leftMargin=54, rightMargin=54,
                         topMargin=64, bottomMargin=52, title="StrataLive Application Development and Software Testing - Consolidated Report",
                         author="Shribhagwan Saich")
        self.addPageTemplates([
            PageTemplate(id="cover", frames=[Frame(54, 52, CW, H-104, id="cover-frame")], onPage=self.cover),
            PageTemplate(id="body", frames=[Frame(54, 52, CW, H-113, id="body-frame")], onPage=self.body),
        ])

    def cover(self, canvas, doc):
        pass

    def body(self, canvas, doc):
        canvas.saveState()
        canvas.setFont("Times-Roman", 8.4)
        canvas.setFillColor(GRAY)
        canvas.drawString(54, H-32, "Shribhagwan Saich | 24BCE1072 | StrataLive Consolidated Report")
        canvas.drawCentredString(W/2, 30, f"Page {doc.page}")
        canvas.restoreState()

    def afterPage(self):
        if self.page == 1:
            self.handle_nextPageTemplate("body")


story = []


def p(text, style="BodyX"):
    story.append(Paragraph(text, ss[style]))


def h1(text):
    story.append(Paragraph(esc(text), ss["H1X"]))
    story.append(HRFlowable(width="100%", thickness=0.8, color=BLUE, spaceAfter=7))


def h2(text):
    story.append(Paragraph(esc(text), ss["H2X"]))


def h3(text):
    story.append(Paragraph(esc(text), ss["H3X"]))


def bullet(text):
    p("&#8226; &nbsp;" + text, "BodyX")


def cap(n, text):
    p(f"<b>Figure {n}:</b> {esc(text)}", "CaptionX")


def tbl(headers, rows, widths=None, small=False):
    cellstyle = ss["SmallX"] if small else ss["CellX"]
    data = [[Paragraph(esc(x), ss["CellHeadX"]) for x in headers]]
    for row in rows:
        data.append([Paragraph(esc(v), cellstyle if not (i == 0 and len(headers) == 2) else ss["CellBoldX"])
                     for i, v in enumerate(row)])
    t = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    t.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,0), BLUE),
        ("BACKGROUND", (0,1), (0,-1), PALE if len(headers) == 2 else colors.white),
        ("GRID", (0,0), (-1,-1), 0.36, colors.HexColor("#909090")),
        ("VALIGN", (0,0), (-1,-1), "TOP"),
        ("LEFTPADDING", (0,0), (-1,-1), 4),
        ("RIGHTPADDING", (0,0), (-1,-1), 4),
        ("TOPPADDING", (0,0), (-1,-1), 3),
        ("BOTTOMPADDING", (0,0), (-1,-1), 3),
    ]))
    story.extend([t, Spacer(1, 10)])


def shot(path, number, caption, width=450):
    file = ROOT/path
    if not file.exists():
        return
    reader = ImageReader(str(file))
    iw, ih = reader.getSize()
    width = min(width, CW)
    height = width*ih/iw
    if height > 385:
        height = 385
        width = height*iw/ih
    story.append(KeepTogether([
        Image(str(file), width=width, height=height, hAlign="CENTER"),
        Paragraph(f"<b>Figure {number}:</b> {esc(caption)}", ss["CaptionX"]),
    ]))


def code(text):
    text = text.strip("\n")
    # Preformatted respects line breaks; keep excerpt widths under the text column.
    story.append(Preformatted(text, ss["CodeX"], maxLineLength=81, splitChars=" /.,;:"))


def codefile(path, chunk=48):
    lines = (ROOT/path).read_text().splitlines()
    cooked = []
    for n, line in enumerate(lines, 1):
        wrapped = textwrap.wrap(line.replace("\t", "  "), width=88,
                                subsequent_indent="    ", break_long_words=True,
                                break_on_hyphens=False) or [""]
        cooked.append(f"{n:03d} {wrapped[0]}")
        cooked.extend("    " + part for part in wrapped[1:])
    for i in range(0, len(cooked), chunk):
        code("\n".join(cooked[i:i+chunk]))


def node(d, x, y, w, h, text, fill=PALE, border=BLUE, size=8.1):
    d.add(Rect(x,y,w,h,strokeColor=border,fillColor=fill,strokeWidth=.8))
    lines = text.split("\n")
    for i, line in enumerate(lines):
        d.add(String(x+w/2, y+h/2+(len(lines)-1)*5-i*10, line,
                     textAnchor="middle", fontName="Times-Bold", fontSize=size,
                     fillColor=colors.HexColor("#1c2733")))


def arrow(d, x1,y1,x2,y2, label=None):
    d.add(Line(x1,y1,x2,y2,strokeColor=BLUE,strokeWidth=1.2))
    import math
    a = math.atan2(y2-y1,x2-x1)
    sz=5
    pts=[x2,y2,x2-sz*math.cos(a-.48),y2-sz*math.sin(a-.48),
         x2-sz*math.cos(a+.48),y2-sz*math.sin(a+.48)]
    d.add(Polygon(pts,fillColor=BLUE,strokeColor=BLUE))
    if label:
        d.add(String((x1+x2)/2,(y1+y2)/2+4,label,textAnchor="middle",
                     fontName="Times-Italic",fontSize=7,fillColor=GRAY))


def flow(steps, width=CW, height=100, caption_number=None, caption_text=None):
    d=Drawing(width,height)
    n=len(steps)
    gap=15
    bw=(width-gap*(n-1))/n
    for i,item in enumerate(steps):
        node(d,i*(bw+gap),22,bw,55,item,size=7.7 if n>4 else 8.2)
        if i<n-1:
            arrow(d,(i+1)*bw+i*gap,49,(i+1)*(bw+gap)-2,49)
    story.append(d)
    if caption_number:
        cap(caption_number,caption_text)


def centered(text, style="CoverX", after=8):
    p(text,style)
    story.append(Spacer(1,after))


# Cover: follows the academic layout, with this student's confirmed identity.
story.append(Spacer(1,76))
centered("StrataLive: Live Streaming and Video-on-Demand Platform", "CoverTitleX", 1)
centered("Application Development and Software Testing", "CoverTitleX", 1)
centered("Consolidated Report", "CoverTitleX", 19)
centered("A REPORT", "CoverX", 7)
centered("submitted by", "CoverX", 6)
centered("Shribhagwan Saich (24BCE1072)", "CoverBoldX", 6)
centered("Course: BCSE301P - Software Engineering Lab", "CoverSmallX", 24)
centered("<i>in partial fulfilment for the award</i>", "CoverX", 3)
centered("of", "CoverX", 5)
centered("B. Tech. Computer Science and Engineering", "CoverBoldX", 5)
centered("School of Computer Science and Engineering", "CoverBoldX", 22)
logo=ROOT/"docs/report/vit-logo.png"
if logo.exists():
    story.append(Image(str(logo),width=260,height=84,hAlign="CENTER"))
story.append(Spacer(1,22))
centered("October - 2026", "CoverBoldX", 0)
story.append(PageBreak())


h1("1. Introduction")
p("This report consolidates the design, implementation and verification of <b>StrataLive</b>, "
  "a local live-streaming and video-on-demand platform. It follows the reference report's "
  "exercise-based sequence: work breakdown structure, schedule, entity-relationship model, "
  "data-flow diagrams, application implementation and practical software testing. The actual "
  "source, local running services and test evidence are used wherever an implementation claim is made.")
p("Section 2 presents the application and architecture. Section 3 documents the six exercises, "
  "with objectives, methods, expected outputs and outcomes. Section 4 describes the modules. "
  "Section 5 reports real test cases and observed defects. Sections 6 and 7 discuss the results "
  "and conclude; Sections 8 and 9 contain references and appendices.")

h1("2. Application Overview")
h2("2.1 Application title and domain")
tbl(["Item","Details"],[
    ("Title","StrataLive - local live-streaming and video-on-demand platform"),
    ("Domain","Creator media platform: live broadcast, viewing, chat, uploaded videos and moderation"),
    ("Users","Viewer, Creator and Admin roles; public users can browse published media"),
    ("Developer","Shribhagwan Saich, Reg. No. 24BCE1072"),
], [112,CW-112])
h2("2.2 Problem statement and objectives")
p("A creator who wants to publish a live event often has to combine separate tools for camera "
  "capture, ingest, playback, chat, stored videos and audience management. StrataLive brings "
  "these functions into one browser-based local application. Its creator studio can publish "
  "webcam video and microphone audio directly, while the same platform serves HLS playback "
  "to viewers and stores videos for later viewing.")
for x in [
    "Let creators create, edit, schedule, start and stop live streams from the browser.",
    "Deliver H.264 video and microphone audio through WebRTC ingest and HLS playback.",
    "Support accounts, role-based authorization, live chat and persistent notifications.",
    "Store uploaded VOD files privately until a creator publishes them.",
    "Give administrators account controls, reports, stream removal and video moderation.",
    "Run all six services locally with Docker Compose, without cloud dependencies.",
]: bullet(x)
h2("2.3 Technologies, languages, frameworks and databases")
tbl(["Area","Technology used"],[
    ("Front end","React 19, TypeScript, Vite 6, CSS, Hls.js 1.6 and STOMP client"),
    ("Backend","Java 21, Spring Boot 3.4.4, Spring Security, WebSocket/STOMP and Maven"),
    ("Database","PostgreSQL 16 with Flyway versioned migration"),
    ("Supporting services","Redis 7 for rate limits and token revocation; MinIO for private video objects"),
    ("Streaming","SRS 5 for WebRTC/WHIP or RTMP ingest and HLS output; Nginx reverse proxy"),
    ("Testing","JUnit/Mockito, Vitest, Node integration scripts, synthetic FFmpeg media and browser checks"),
    ("Orchestration","Docker Compose, isolated stratalive-local project and persistent named volumes"),
], [125,CW-125])
h2("2.4 System requirements and architecture")
p("Docker Desktop is required for the normal local startup. A current browser with camera and "
  "microphone permissions is required for direct broadcasting. The site is at "
  "<b>http://localhost:18080</b>. Nginx serves the React bundle and proxies API, WebSocket "
  "and HLS traffic. Browser media reaches SRS over localhost UDP 18000. PostgreSQL, Redis, "
  "MinIO and Spring Boot remain inside the Compose network.")
flow(["Browser\nReact / Hls.js", "Nginx\n:18080", "Spring Boot\nAPI / WS", "PostgreSQL\nRedis / MinIO"],
     caption_number=1,caption_text="Layered application path for pages, APIs and persistent data.")
p("For live media, the browser gets the webcam and microphone with getUserMedia, creates a "
  "WebRTC peer connection and posts its SDP offer to an authenticated Spring endpoint. The "
  "backend checks the creator and stream owner, passes the offer to SRS's private WHIP API "
  "and keeps the stream key server-side. SRS converts Opus audio to AAC for HLS viewing.")
flow(["Webcam + mic", "WebRTC / WHIP", "SRS", "HLS / Nginx", "Viewer"],
     caption_number=2,caption_text="Direct local broadcast and viewing pipeline.")
h2("2.5 Data design and implementation mapping")
tbl(["Entity","Stored in","Important fields"],[
    ("USER","PostgreSQL users","id, email, password_hash, role, enabled"),
    ("STREAM","PostgreSQL streams","creator_id, title, scheduled_at, status, stream_key"),
    ("VIDEO","PostgreSQL videos + MinIO","creator_id, object_key, size_bytes, published"),
    ("CHAT_MESSAGE","PostgreSQL chat_messages","stream_id, user_id, body, created_at"),
    ("NOTIFICATION","PostgreSQL notifications","user_id, body, is_read"),
    ("REPORT","PostgreSQL reports","reporter_id, stream_id or video_id, reason, status"),
], [92,130,CW-222])
p("Redis holds temporary revocation and rate-limit keys; it is not the system of record. "
  "SRS writes live HLS segments; MinIO stores uploaded VOD bytes. Flyway V1 creates the "
  "six relational tables and the report-target constraint.")

h1("3. Exercises Completed")
tbl(["No.","Exercise","Deliverable"],[
    ("1","Work Breakdown Structure","Three-task hierarchy and package dictionary"),
    ("2","Project Schedule","Eight-week planning Gantt chart and dependency table"),
    ("3","Entity Relationship Diagram","Six-table ER design reflecting Flyway V1"),
    ("4","Data Flow Diagrams","Context and Levels 1, 2 and 3 for live publishing"),
    ("5","Application Implementation","Running six-service local application"),
    ("6","Practical Software Testing","Automated suites, media pipeline and browser evidence"),
], [30,185,CW-215])
p("The WBS and Gantt chart below are a <b>retrospective academic plan</b> for this completed "
  "implementation. Their weeks are planning units, not a claim about the project's actual "
  "calendar history. The ER diagram, DFDs and implementation tables describe the code and "
  "running local system as verified on 25 October 2026.")

h2("3.1 Exercise 1: Work Breakdown Structure (WBS)")
p("<b>Objective.</b> Divide the project into manageable packages whose outputs can be reviewed "
  "and tested independently. <b>Procedure.</b> Separate the work into A Planning and Design, "
  "B Development, and C Testing and Delivery; then map each branch to concrete artifacts.")
flow(["StrataLive project", "A Planning\nand design", "B Development", "C Testing\nand delivery"],
     caption_number=3,caption_text="WBS Level 1: project and three major tasks.")
tbl(["ID","Package","Deliverable"],[
    ("A.1","Requirements and user roles","Feature list, role matrix and local constraints"),
    ("A.2","Architecture and data model","Service diagram, ER diagram and migration"),
    ("A.3","Process and UI design","DFD hierarchy and creator/viewer flows"),
    ("B.1","Frontend implementation","React pages, player, studio, forms"),
    ("B.2","Backend implementation","Authentication, APIs, STOMP and callbacks"),
    ("B.3","Media and infrastructure","SRS, Nginx, Compose, MinIO and Redis"),
    ("C.1","Functional testing","Unit, API, WebSocket and media checks"),
    ("C.2","Browser and regression testing","End-to-end UI verification and fixes"),
    ("C.3","Documentation and delivery","README, architecture, tests and report"),
], [42,167,CW-209])
p("A more detailed WBS dictionary follows. Each numbered work package has a concrete "
  "artifact or check, so that the nine sub-tasks can be audited against the repository.")
tbl(["ID","Work package","Deliverable / acceptance evidence"],[
    ("A.1.1","Define viewer needs","Public catalog, live watch and VOD requirements"),
    ("A.1.2","Define creator needs","Stream management, browser broadcast and upload flows"),
    ("A.1.3","Define admin needs","Moderation, account and reporting actions"),
    ("A.2.1","Choose service stack","React, Spring, SRS, database and object storage mapping"),
    ("A.2.2","Design relational data","Six-table ER model and Flyway V1 migration"),
    ("A.2.3","Define access policy","Role and ownership checks for protected operations"),
    ("A.3.1","Model live data flow","DFD Levels 0-3 and WHIP signaling path"),
    ("A.3.2","Design viewer interface","Home, detail, player, chat and VOD screens"),
    ("A.3.3","Design creator interface","Preview, device controls, stream and video forms"),
    ("B.1.1","Build navigation and auth UI","Registration/login/profile and responsive header"),
    ("B.1.2","Build discovery and playback","Catalog, search, Hls.js player and retry states"),
    ("B.1.3","Build creator studio","Camera/mic preview and WebRTC publisher"),
    ("B.2.1","Build account API","BCrypt, JWT, revocation and role checks"),
    ("B.2.2","Build stream API","Metadata, scheduling, keys, WHIP and SRS callbacks"),
    ("B.2.3","Build interaction API","Chat persistence, notifications and reports"),
    ("B.3.1","Configure data services","PostgreSQL, Redis and private MinIO"),
    ("B.3.2","Configure media server","SRS WebRTC/RTMP ingest, HLS output"),
    ("B.3.3","Configure local routing","Nginx reverse proxy and Compose health checks"),
    ("C.1.1","Test security and API","JWT, roles, ownership and validation cases"),
    ("C.1.2","Test media pipeline","Synthetic WebRTC/RTMP to HLS video/audio"),
    ("C.1.3","Test moderation","Live publisher disconnect and content controls"),
    ("C.2.1","Verify viewer browser flow","Live transition, playback and chat"),
    ("C.2.2","Verify creator browser flow","Studio, upload and notifications"),
    ("C.2.3","Fix regressions","Schedule, private STOMP, API response and HLS retry"),
    ("C.3.1","Write user instructions","README startup and direct broadcasting steps"),
    ("C.3.2","Document architecture/tests","Architecture and verification markdown"),
    ("C.3.3","Prepare consolidated report","This PDF with diagrams, results and appendices"),
], [49,183,CW-232])
p("<b>Expected versus actual.</b> The WBS asks for a traceable package for every major feature. "
  "The repository contains the frontend, backend, media server configuration, Compose setup, "
  "tests and documentation corresponding to all nine sub-tasks. The breakdown is used as "
  "the input to the schedule in Exercise 2.")

h2("3.2 Exercise 2: Project Schedule (Gantt Chart)")
p("<b>Objective.</b> Show dependencies and opportunities for overlapping work. "
  "<b>Procedure.</b> Place the nine WBS packages on an eight-week academic plan. "
  "Design precedes final integration; frontend and backend development overlap; "
  "documentation begins during testing.")
g = Drawing(CW,215)
tasks=[("Requirements",0,2),("Architecture / ER / DFD",1,3),
       ("Frontend",2,5),("Backend / database",2,5),("Media services",3,6),
       ("Integration",5,7),("Testing / fixes",6,8),("Documentation",6,8)]
gx=155; gw=(CW-gx)/8
for wk in range(8):
    g.add(String(gx+wk*gw+gw/2,199,f"W{wk+1}",fontName="Times-Bold",fontSize=8,textAnchor="middle",fillColor=BLUE))
    g.add(Line(gx+wk*gw,14,gx+wk*gw,194,strokeColor=colors.HexColor("#cccccc"),strokeWidth=.4))
for i,(name,start,end) in enumerate(tasks):
    y=174-i*20
    g.add(String(2,y+4,name,fontName="Times-Roman",fontSize=8.4))
    g.add(Rect(gx+start*gw,y,gw*(end-start)-2,12,fillColor=BLUE if i<2 else colors.HexColor("#4080A9") if i<5 else colors.HexColor("#6A9A6C"),strokeColor=None))
    g.add(Line(0,y-4,CW,y-4,strokeColor=colors.HexColor("#dddddd"),strokeWidth=.35))
story.append(g); cap(4,"Retrospective eight-week planning Gantt chart (weeks are illustrative).")
tbl(["#","Activity","Start","End","Dependency"],[
    ("1","Requirements and local constraints","W1","W2","None"),
    ("2","Architecture, ER and DFD design","W2","W3","1"),
    ("3","Frontend pages and forms","W3","W5","1-2"),
    ("4","Backend APIs and database","W3","W5","2"),
    ("5","WebRTC, SRS, HLS and proxy","W4","W6","2, 4"),
    ("6","Account, VOD and chat integration","W5","W6","3-5"),
    ("7","Automated unit/API checks","W6","W7","3-6"),
    ("8","Media and browser end-to-end checks","W7","W8","5-7"),
    ("9","Defect correction and regression","W7","W8","7-8"),
    ("10","Documentation and report","W7","W8","1-9"),
], [24,230,50,45,CW-349])
tbl(["Aspect","Expected output","Planned outcome"],[
    ("Dependencies","Design before integration","A.1-A.3 precede final C.1 testing"),
    ("Parallel work","Overlap independent tasks","Frontend, backend and media services overlap"),
    ("Duration","Complete academic plan","Eight planning weeks; no historical dates asserted"),
], [75,178,CW-253])
p("<b>Result and conclusion.</b> The schedule shows an achievable order for the WBS packages "
  "and a clear integration window. It is a design exercise rather than a log of actual work dates.")

h2("3.3 Exercise 3: Entity Relationship (ER) Diagram")
p("<b>Objective.</b> Model the data that must persist and the cardinality of its relationships. "
  "<b>Procedure.</b> Read the Flyway V1 migration and represent its six tables as entities, "
  "with primary keys and foreign keys. PostgreSQL enforces the listed references.")
er=Drawing(CW,260)
node(er,174,194,140,56,"USER\nid PK | email | role",colors.HexColor("#E7F1FC"))
node(er,7,105,136,56,"STREAM\nid PK | creator_id FK",colors.HexColor("#ECF5EA"))
node(er,344,105,136,56,"VIDEO\nid PK | creator_id FK",colors.HexColor("#F6EAF0"))
node(er,7,12,136,56,"CHAT_MESSAGE\nstream_id / user_id FK",colors.HexColor("#F8F1E7"))
node(er,174,12,140,56,"NOTIFICATION\nuser_id FK",colors.HexColor("#EAF0F6"))
node(er,344,12,136,56,"REPORT\nreporter / target FK",colors.HexColor("#F8F1E7"))
arrow(er,202,194,112,161,"1:N creates")
arrow(er,287,194,383,161,"1:N uploads")
arrow(er,85,105,85,68,"1:N has")
arrow(er,245,194,245,68,"1:N receives")
arrow(er,287,201,411,68,"1:N files")
arrow(er,143,40,174,210,"N:1 author")
story.append(er);cap(5,"ER diagram corresponding to the six implemented relational tables.")
tbl(["Entity","Primary key","Foreign keys and relationship"],[
    ("USER","id","Parent of streams, videos, messages, notifications and reports"),
    ("STREAM","id","creator_id -> users.id; one stream has many chat messages"),
    ("VIDEO","id","creator_id -> users.id; stored object_key is unique"),
    ("CHAT_MESSAGE","id","stream_id -> streams.id; user_id -> users.id"),
    ("NOTIFICATION","id","user_id -> users.id"),
    ("REPORT","id","reporter_id -> users.id; exactly one of stream_id/video_id set"),
], [90,82,CW-172])
tbl(["Entity A","Relationship","Entity B","Cardinality"],[
    ("USER","creates","STREAM","1 : N"),
    ("USER","uploads","VIDEO","1 : N"),
    ("STREAM","contains","CHAT_MESSAGE","1 : N"),
    ("USER","authors","CHAT_MESSAGE","1 : N"),
    ("USER","receives","NOTIFICATION","1 : N"),
    ("USER","files","REPORT","1 : N"),
    ("STREAM","target of","REPORT","1 : N, optional target"),
    ("VIDEO","target of","REPORT","1 : N, optional target"),
], [92,150,148,CW-390])
p("<b>Expected versus actual.</b> The model and migration agree on six entities and their "
  "foreign keys. A check constraint enforces exactly one report target. Redis, MinIO and SRS "
  "are supporting stores or services, not additional relational entities.")

h2("3.4 Exercise 4: Data Flow Diagrams (Levels 0 to 3)")
p("<b>Objective.</b> Follow a direct browser broadcast from creator input to viewer output "
  "at progressively finer levels. <b>Procedure.</b> Balance the same external actor and "
  "media flows at each level and name the PostgreSQL, Redis and SRS stores/services.")
flow(["Creator", "0.0 StrataLive", "Viewer / Admin"],
     caption_number=6,caption_text="Level 0 context DFD: creator input and viewer/admin outputs.")
p("At context level the creator supplies login data, stream metadata and camera/microphone "
  "media. The viewer receives catalog data, live HLS media and chat. The admin supplies "
  "moderation decisions and receives reports and statistics.")
flow(["1.0 Accounts", "2.0 Streams", "3.0 Media", "4.0 Chat / VOD", "5.0 Admin"],
     caption_number=7,caption_text="Level 1 DFD: five principal process groups.")
p("Account and stream records flow to PostgreSQL; token revocation and rate counters flow to "
  "Redis. SRS handles live media; MinIO handles uploaded VOD objects. Real-time messages "
  "pass through Spring STOMP before being persisted and delivered.")
flow(["2.1 Create\nstream", "2.2 Authorize\nbroadcast", "2.3 Ingest\nWebRTC", "2.4 Deliver\nHLS"],
     caption_number=8,caption_text="Level 2 DFD: detailed stream and broadcast path.")
flow(["2.2.1 JWT", "2.2.2 Role", "2.2.3 Owner", "2.2.4 SDP", "2.2.5 WHIP"],
     caption_number=9,caption_text="Level 3 DFD: authorization and signaling inside process 2.2.")
tbl(["Data store / service","Data received","Data returned"],[
    ("D1 PostgreSQL","User, stream, video, chat, notification, report records","Profiles, catalogs, ownership and history"),
    ("D2 Redis","Revoked token identifiers and rate counters","Revocation and limit decisions"),
    ("D3 MinIO","Uploaded MP4/WebM object bytes","Authorized VOD byte stream"),
    ("D4 SRS","WebRTC/RTMP media and publish token","WHIP answer, HLS media and callbacks"),
], [103,180,CW-283])
p("<b>Balancing check.</b> The Level 0 creator input becomes Level 1 account/stream/media "
  "flows. Level 2 expands the stream path into creation, authorization, ingest and delivery. "
  "Level 3 expands authorization without introducing a new external actor: the same creator "
  "offers SDP, Spring checks identity and ownership, and SRS returns the answer. The viewer "
  "still receives HLS through Nginx.")
tbl(["Aspect","Expected output","Actual implementation"],[
    ("Hierarchy","Context through detailed process","Levels 0, 1, 2 and 3 shown above"),
    ("Authorization","Only owner may publish","JWT, active role and stream ownership verified"),
    ("Media output","Viewers receive video and audio","SRS WebRTC ingest to HLS H.264/AAC"),
], [85,165,CW-250])
p("<b>Result and conclusion.</b> The process model matches the browser studio and the Spring "
  "broadcast endpoint. The stream key is used server-side and is not returned in the SDP answer.")

h2("3.5 Exercise 5: Application Implementation")
p("<b>Objective.</b> Produce a working local application following the data and process models. "
  "<b>Implementation.</b> React renders the site and creator studio; Spring Boot handles "
  "identity, business rules, APIs and WebSocket messages; PostgreSQL, Redis, MinIO and SRS "
  "provide persistence and media services. Nginx exposes one browser origin.")
shot("docs/homepage.png",10,"Home page of the implemented StrataLive application.")
tbl(["Requirement","Implemented output"],[
    ("Account lifecycle","Registration, login, profile editing, logout and token revocation"),
    ("Live creation","Scheduled streams, browser camera/mic publishing and optional RTMP keys"),
    ("Viewing","HLS player, live/upcoming state, error retry and public catalog"),
    ("Interaction","Authenticated chat, creator notifications and read state"),
    ("VOD","Private upload, creator management, publication and range-enabled playback"),
    ("Moderation","User role/status, stream removal, report resolution and video unpublish"),
], [127,CW-127])
p("<b>Result and conclusion.</b> Docker Compose reports all six project services healthy. "
  "The application is accessible at localhost:18080. Browser broadcast can be started by "
  "opening Creator studio, enabling devices, allowing browser permissions and choosing Go Live.")

h2("3.6 Exercise 6: Practical Software Testing")
p("<b>Objective.</b> Test the highest-risk module, live broadcasting, through its authorization, "
  "signaling, video/audio delivery and stop workflow. <b>Procedure.</b> Execute frontend "
  "tests, backend JWT tests, API/WebSocket integration scripts, RTMP/moderation scripts and "
  "a synthetic WebRTC media test. Observe the real application in a browser.")
tbl(["Expected output","Actual evidence"],[
    ("Protected publishing","Viewer and unauthenticated broadcast requests rejected"),
    ("Video and audio delivered","Synthetic H.264 + Opus publish; HLS H.264 + AAC verified"),
    ("Clean stop","WebRTC publisher disconnected and stream becomes ENDED"),
    ("Real UI","Creator studio, HLS viewing, VOD playback, chat and notifications checked"),
], [155,CW-155])
p("<b>Result and conclusion.</b> The tested local pipeline functions end to end. Automated "
  "media tests use generated frames and tones. A real user's camera and microphone become "
  "available only after they grant browser and macOS permissions.")

h1("4. Application Modules")
p("The seven modules below share the authenticated API and the local services. Each table lists "
  "functionality, inputs, outputs and dependencies in the style of the reference report.")

modules=[
 ("4.1 Authentication and Profile",[
  ("Functionality","Register, log in, log out, edit display name, use VIEWER/CREATOR/ADMIN roles"),
  ("Inputs","Email, password, display name and JWT bearer token"),
  ("Outputs","Account profile, role-aware navigation, validation and access errors"),
  ("Dependencies","Spring Security, BCrypt, JWT, PostgreSQL, Redis"),
 ]),
 ("4.2 Discovery and Live Player",[
  ("Functionality","Browse live/upcoming streams; search and open stream detail; play HLS"),
  ("Inputs","Stream selection, search text and viewer play/unmute action"),
  ("Outputs","Catalog, status, adaptive HLS video/audio, chat history and error states"),
  ("Dependencies","React, Hls.js, Nginx, Spring API and SRS"),
 ]),
 ("4.3 Creator Studio and Browser Broadcast",[
  ("Functionality","Create/edit/schedule streams; preview camera/mic; Go Live, mute, camera off and Stop Live"),
  ("Inputs","Stream metadata, device permissions, webcam video and microphone audio"),
  ("Outputs","Private preview, live publishing status and public HLS stream"),
  ("Dependencies","getUserMedia, RTCPeerConnection, WHIP endpoint, SRS and PostgreSQL"),
 ]),
 ("4.4 Live Chat",[
  ("Functionality","Send and receive messages in a stream with validation and rate limits"),
  ("Inputs","Signed-in user, stream ID and message up to 500 characters"),
  ("Outputs","Live topic delivery, history and private validation errors"),
  ("Dependencies","Spring STOMP, PostgreSQL, Redis and JWT"),
 ]),
 ("4.5 Video on Demand",[
  ("Functionality","Upload, edit, publish/unpublish, play and delete creator videos"),
  ("Inputs","MP4/WebM file up to 500 MB, title, description and publish flag"),
  ("Outputs","Public catalog or private authorized playback; byte-range responses"),
  ("Dependencies","MinIO, PostgreSQL, Spring multipart API and HTML video"),
 ]),
 ("4.6 Notifications",[
  ("Functionality","Record stream lifecycle events and mark notifications read"),
  ("Inputs","SRS publish/unpublish events and read action"),
  ("Outputs","Creator-only live STOMP delivery and persistent history"),
  ("Dependencies","Spring WebSocket, PostgreSQL and JWT"),
 ]),
 ("4.7 Administration and Reports",[
  ("Functionality","Search users, set roles/status, remove streams, unpublish video and resolve reports"),
  ("Inputs","Admin actions and viewer reports"),
  ("Outputs","Real counts, moderation state and publisher disconnect where applicable"),
  ("Dependencies","ADMIN authorization, PostgreSQL and private SRS client API"),
 ]),
]
for title, rows in modules:
    h2(title)
    tbl(["Aspect","Description"],rows,[100,CW-100])
    if title.startswith("4.2"):
        shot("docs/live-browser.png",11,"Live HLS playback in a real browser with decoded media.")
    if title.startswith("4.3"):
        shot("docs/browser-studio.png",12,"Creator studio with direct camera and microphone controls.")
    if title.startswith("4.5"):
        shot("docs/vod-browser.png",13,"Private VOD playback completed in the browser.")
h2("4.8 Storage and local service layer")
p("PostgreSQL is the system of record. Flyway creates the schema on startup. MinIO stores "
  "uploaded file bytes separately from video metadata. Redis stores temporary rate counters "
  "and revoked JWT identifiers. SRS stores transient live media segments and serves HLS "
  "through Nginx. Compose named volumes preserve data across ordinary restarts.")

h1("5. Software Testing")
h2("5.1 Selected module and justification")
p("The selected module is <b>Browser Live Broadcasting</b>. It crosses the most boundaries: "
  "browser device capture, JWT and role authorization, SDP signaling, encrypted WebRTC "
  "transport, SRS ingest, audio conversion, HLS delivery, status callbacks and cleanup. "
  "A failure at any boundary can leave viewers on Upcoming, omit audio or keep a publisher "
  "connected after Stop Live.")
h2("5.2 Testing tools and reason for selection")
tbl(["Tool","Purpose"],[
    ("Vitest","Frontend API and browser broadcast state/lifecycle tests"),
    ("JUnit/Mockito","JWT signing, tampering and revocation test"),
    ("Node scripts","Real HTTP and STOMP integration tests"),
    ("werift + FFmpeg","Native WebRTC session and synthetic H.264/Opus media"),
    ("ffprobe","Independent verification of HLS segment video/audio codecs"),
    ("Browser","UI, HLS decoding, VOD, chat, notifications and workflow inspection"),
], [110,CW-110])
h2("5.3 Testing procedure and configuration")
tbl(["Item","Value"],[
    ("Host","Local macOS; Docker Desktop; project-scoped Compose services"),
    ("Application","http://localhost:18080; SRS UDP 18000 and optional RTMP 11935"),
    ("Frontend check","npm test, npm run lint, npm run build"),
    ("Backend check","maven:3.9-eclipse-temurin-21 container, mvn test"),
    ("Integration","node tests/integration.mjs; node tests/rtmp.mjs; node tests/moderation.mjs"),
    ("WebRTC media","cd tests; npm ci; npm run webrtc"),
    ("Test fixtures","Generated H.264 color bars and Opus tone; physical devices not accessed"),
], [110,CW-110])
p("The procedure used isolated test accounts and streams, authenticated API calls, real SRS "
  "callbacks and actual HLS files. Temporary test streams were hidden after runs. The "
  "existing user-owned stream was preserved.")
h2("5.4 Test cases and test data")
p("The cases use role classes (unauthenticated, viewer, creator/admin), valid and invalid "
  "payloads, boundary-sized inputs and the stream lifecycle. Pass means the named automated "
  "check succeeded in the local runs recorded in docs/testing.md; no invented case count or "
  "benchmark timing is included.")
cases=[
 ("TC01","Registration","Valid viewer data","Account created","Pass"),
 ("TC02","Password boundary","Oversized UTF-8 password","Rejected with 400","Pass"),
 ("TC03","Login and JWT","Correct credentials","Signed token and profile","Pass"),
 ("TC04","Revocation","Logout then reuse token","Protected request rejected","Pass"),
 ("TC05","Role guard","Viewer creates stream","Forbidden","Pass"),
 ("TC06","Schedule","Create/edit local time","Stored scheduled timestamp","Pass"),
 ("TC07","Key rotation","Old ingest token","Old token rejected","Pass"),
 ("TC08","WHIP access","No JWT or viewer JWT","Forbidden","Pass"),
 ("TC09","SDP validation","Invalid offer","400 validation response","Pass"),
 ("TC10","WebRTC connect","Valid H.264/Opus offer","ICE/DTLS connected","Pass"),
 ("TC11","Video HLS","Synthetic H.264 frames","HLS segment has H.264","Pass"),
 ("TC12","Audio HLS","Synthetic Opus tone","HLS segment has AAC","Pass"),
 ("TC13","Stop Live","DELETE broadcast","Publisher gone; ENDED","Pass"),
 ("TC14","Disabled creator","New ingest after disable","Rejected","Pass"),
 ("TC15","Chat delivery","Authenticated STOMP message","Live and stored","Pass"),
 ("TC16","Chat limits","Invalid/rate-limited message","Private error","Pass"),
 ("TC17","Notification privacy","Other user's queue","No private access","Pass"),
 ("TC18","VOD access","Private/public MP4","Authorization and ranges","Pass"),
 ("TC19","Moderation","Remove active stream","Publisher disconnected","Pass"),
 ("TC20","Frontend state","Failed/aborted publish","Local peer cleaned up","Pass"),
]
tbl(["ID","Scenario","Test data/input","Expected result","Result"],cases,
    [35,92,120,194,CW-441])
h2("5.5 Actual output generated by testing tools")
p("The latest local frontend run reported <b>2 test files passed and 6 tests passed</b> "
  "(Vitest 5.0.5, exit code 0). Docker Compose reported the six services - backend, web, "
  "PostgreSQL, Redis, MinIO and SRS - as <b>healthy</b>. The end-to-end WebRTC script "
  "connected over ICE/DTLS, published synthetic H.264 and Opus, confirmed HLS H.264/AAC "
  "with ffprobe, and verified stop/disconnection. Additional integration, RTMP and moderation "
  "runs are summarized in the project's testing record.")
code("""RUN  v5.0.5
Test Files  2 passed (2)
Tests       6 passed (6)
Exit code:  0""")
cap(14,"Excerpt of the latest frontend test output (25 October 2026).")
tbl(["Check","Observed outcome"],[
    ("Docker Compose","All 6 StrataLive services healthy"),
    ("Frontend unit tests","6 / 6 passed across 2 files"),
    ("Maven JWT test","Passed in prior local verification"),
    ("Frontend lint/build","Passed in prior local verification"),
    ("WebRTC media","Connected; HLS video H.264 and audio AAC verified"),
    ("Browser UI","Live HLS decoded, private VOD played, chat/notification checked"),
], [155,CW-155])
h2("5.6 Screenshots of execution and reports")
shot("docs/browser-studio.png",15,"Creator studio exposes direct webcam and microphone broadcasting.")
shot("docs/live-browser.png",16,"Viewer page decoded the local HLS stream during browser verification.")
p("The screenshots show actual local browser state. The studio capture shows the explicit "
  "Enable camera and microphone control; it is not evidence that physical devices were "
  "captured automatically. The protocol test used generated media.")
h2("5.7 Identification of defects")
tbl(["ID / title","Cause and observed effect","Corrective action"],[
    ("D1: scheduled time write","Passing Instant directly to JDBC caused a stream schedule save failure","Convert to java.sql.Timestamp before JDBC write"),
    ("D2: private STOMP queue","Wrong broker prefix prevented delivery to user-specific destinations","Configure /queue broker prefix and verify private delivery"),
    ("D3: empty API response","Frontend attempted JSON parse for successful empty responses","Treat empty success bodies as undefined"),
    ("D4: initial HLS 404","Player could request the playlist before first segment existed","Retry initial network failure and recover playback"),
], [90,200,CW-290])
h2("5.8 Corrective action and regression check")
p("The four issues above were discovered during implementation, corrected in the application "
  "and exercised again through targeted tests or browser checks. D1 is covered by scheduled "
  "stream create/edit assertions; D2 by live notifications, private errors and forbidden "
  "subscriptions; D3 by the API client test and successful mutations; D4 by a browser live "
  "transition that initially waited for SRS to prepare HLS and then played.")
h2("5.9 Summary of testing results")
tbl(["Test group","Evidence","Result"],[
    ("Frontend client and broadcast lifecycle","6 Vitest assertions","Passed"),
    ("Backend JWT security","Maven test","Passed"),
    ("API/WebSocket/roles","Integration script","Passed"),
    ("RTMP and moderation","Real SRS publisher scripts","Passed"),
    ("Browser WebRTC video/audio","werift + synthetic FFmpeg + ffprobe","Passed"),
    ("Browser UI","HLS, VOD, chat and notification interaction","Passed"),
], [150,220,CW-370])
p("<b>Limits.</b> These results establish local operation, not capacity at production load "
  "or a formal security audit. The physical camera/microphone permission path requires "
  "the user's approval and was not automatically captured in testing. Uploaded VOD is not "
  "transcoded; private VOD is downloaded in full before playback.")

h1("6. Results and Discussion")
h2("6.1 Implementation outcomes")
p("StrataLive runs as a local six-service application. A creator can start camera and microphone "
  "broadcast from the browser, viewers can watch HLS with sound, chat runs over authenticated "
  "WebSocket, VOD files are stored in MinIO and admins can moderate accounts and content. "
  "The six relational entities and DFD media path map to implemented code.")
h2("6.2 Exercises completed")
tbl(["No.","Exercise","Outcome","Status"],[
    ("1","WBS","Three major tasks and nine packages","Documented"),
    ("2","Gantt","Eight-week illustrative schedule","Documented"),
    ("3","ER","Six actual database tables","Implemented"),
    ("4","DFD","Levels 0-3 for browser publishing","Documented"),
    ("5","Application","Local full-stack platform","Working"),
    ("6","Testing","Unit, integration, media and browser checks","Passed locally"),
], [30,95,210,CW-335])
h2("6.3 Testing observations")
p("The highest-value tests crossed service boundaries: disabled creators could not ingest, "
  "stream-key rotation invalidated the old token, a WebRTC offer produced HLS video/audio, "
  "and Stop Live disconnected the publisher and ended the stream. Unit tests alone would not "
  "have demonstrated these outcomes. Browser checks caught the need to recover when the "
  "HLS playlist is briefly unavailable just after going live.")
h2("6.4 Challenges encountered")
for x in [
    "SRS needed a localhost WebRTC candidate and an exposed UDP port while its private WHIP API stayed inside Compose.",
    "The browser's Opus track needed SRS conversion to AAC for HLS compatibility.",
    "STOMP private destinations required both JWT revalidation and the correct /queue broker prefix.",
    "Scheduling needed a JDBC Timestamp conversion for PostgreSQL writes.",
    "The first HLS manifest can appear after the status turns LIVE, so the player must retry.",
]: bullet(x)
h2("6.5 Improvements made and future work")
p("Completed improvements include direct browser broadcasting, retryable HLS startup, "
  "private WebSocket delivery, authenticated stop/disconnect, schedule persistence and "
  "more precise API error handling. Future work could add public HTTPS deployment, "
  "adaptive transcoding, resumable private VOD streaming, load tests and a formal security "
  "review. These are not claimed as part of the current local build.")

h1("7. Conclusion")
p("The StrataLive project combines academic design artifacts with a real, tested local media "
  "application. The WBS and Gantt chart organize the work; the ER model describes the "
  "PostgreSQL schema; and DFD Levels 0 through 3 explain the direct browser broadcast "
  "pipeline. React, Spring Boot, SRS, PostgreSQL, Redis, MinIO, Nginx and Docker Compose "
  "form the working system.")
p("Practical testing checked protected publishing, synthetic webcam/microphone transport, "
  "HLS video and audio, live stop, chat, notifications, VOD and moderation. The resulting "
  "application can be started locally and used without third-party broadcasting software. "
  "The report distinguishes verified functionality from proposed future work and from "
  "physical-device permission testing that only the user can complete.")

h1("8. References")
refs=[
 "[1] I. Sommerville, Software Engineering, 10th ed. Pearson, 2016.",
 "[2] R. S. Pressman and B. R. Maxim, Software Engineering: A Practitioner's Approach, 9th ed. McGraw-Hill, 2019.",
 "[3] P. P.-S. Chen, 'The Entity-Relationship Model: Toward a Unified View of Data,' ACM TODS, vol. 1, no. 1, 1976.",
 "[4] Spring, Spring Boot Reference Documentation, https://docs.spring.io/spring-boot/ .",
 "[5] React, React Documentation, https://react.dev/ .",
 "[6] W3C, WebRTC 1.0: Real-Time Communication Between Browsers, https://www.w3.org/TR/webrtc/ .",
 "[7] IETF, WebRTC-HTTP Ingestion Protocol (WHIP), RFC 9725, https://www.rfc-editor.org/rfc/rfc9725.html .",
 "[8] SRS, SRS 5 WebRTC Documentation, https://ossrs.net/lts/en-us/docs/v5/doc/webrtc .",
 "[9] PostgreSQL, PostgreSQL Documentation, https://www.postgresql.org/docs/ .",
 "[10] Docker, Docker Compose Documentation, https://docs.docker.com/compose/ .",
 "[11] StrataLive local source, README.md, docs/architecture.md and docs/testing.md, 2026.",
]
for x in refs: p(esc(x),"SmallX")

h1("9. Appendix")
p("The complete application and tests are supplied in the StrataLive project directory. "
  "The excerpts and inventory below identify the relevant source without reproducing "
  "secret values from the untracked .env file.")
h2("Appendix A: Application source code (relevant excerpts)")
h3("A.1 Relational schema and ownership")
code("""CREATE TABLE streams (
  id UUID PRIMARY KEY,
  creator_id UUID NOT NULL REFERENCES users(id),
  title VARCHAR(150) NOT NULL,
  scheduled_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'UPCOMING',
  stream_key VARCHAR(128) NOT NULL UNIQUE
);""")
p("Source: backend/src/main/resources/db/migration/V1__initial.sql. The full migration "
  "also creates users, videos, chat_messages, notifications and reports.","SmallX")
h3("A.2 Authenticated browser publishing")
code("""POST /api/creator/streams/{id}/broadcast
Content-Type: application/sdp
Authorization: Bearer <JWT>

1. Check active creator and stream ownership.
2. Validate offer with audio and video sections.
3. Forward offer and server-held stream key to private SRS WHIP API.
4. Return SDP answer; retain no stream key in the response.

DELETE /api/creator/streams/{id}/broadcast
  -> disconnect publisher and set status ENDED.""")
p("Source: backend/src/main/java/local/stratalive/Api.java and "
  "frontend/src/browserBroadcast.ts. The sequence is condensed for readability.","SmallX")
h3("A.3 STOMP chat destinations")
code("""Client SEND:       /app/chat/{streamId}
Public SUBSCRIBE:  /topic/streams/{streamId}/chat
Private SUBSCRIBE: /user/queue/notifications
Private errors:    /user/queue/errors""")
p("Source: backend/src/main/java/local/stratalive/WebSocketConfig.java and Api.java. "
  "JWT and enabled-account checks run on connect and protected frames.","SmallX")
h3("A.4 HLS and browser media")
code("""Browser: getUserMedia(video + audio) -> RTCPeerConnection
Offer:   authenticated application/sdp POST to Spring
Ingest:  SRS WebRTC/WHIP on localhost UDP 18000
View:    HLS through Nginx /hls and /live routes
Stop:    close peer + tracks; authenticated DELETE""")
p("Source: frontend/src/BrowserBroadcaster.tsx, browserBroadcast.ts, "
  "frontend/nginx.conf and srs.conf.","SmallX")
h2("Appendix B: Test source and case mapping")
tbl(["File","Coverage"],[
    ("frontend/src/api.test.ts","JWT headers, error response and empty-success handling"),
    ("frontend/src/browserBroadcast.test.ts","Publish connection, failure cleanup and accepted-session cleanup"),
    ("backend/.../SecurityConfigTest.java","JWT signature, tampering and revocation"),
    ("tests/integration.mjs","Accounts, roles, streams, VOD, STOMP, reports and callbacks"),
    ("tests/rtmp.mjs","RTMP ingest and HLS segment generation"),
    ("tests/moderation.mjs","Active publisher removal"),
    ("tests/webrtc.mjs","Synthetic H.264/Opus WebRTC to HLS and Stop Live"),
], [225,CW-225])
p("The complete selected-module test source is reproduced below with line numbers. Long "
  "source lines are wrapped for print; the executable files in the repository remain unchanged.")
h3("B.1 Complete WebRTC media integration test (tests/webrtc.mjs)")
codefile("tests/webrtc.mjs")
h3("B.2 Complete browser broadcast lifecycle tests")
codefile("frontend/src/browserBroadcast.test.ts")
h2("Appendix C: Test evidence and commands")
code("""docker compose up -d --build
docker compose ps
cd frontend && npm test && npm run lint && npm run build
cd tests && npm ci && npm run webrtc
node tests/integration.mjs
node tests/rtmp.mjs
node tests/moderation.mjs""")
p("The backend unit test uses the Maven Java 21 build container documented in README.md. "
  "The frontend and Compose outputs summarized in Section 5.5 were checked again for this "
  "report. More detailed verification and its limits are in docs/testing.md.")
h3("C.1 JUnit XML report from the actual Vitest run")
p("A fresh JUnit-format report was generated for this consolidated document. It records "
  "six test cases across two suites, with zero failures and zero errors. The complete XML "
  "is supplied as docs/report/test-results.xml.","SmallX")
tbl(["Suite / case","Result"],[
    ("api: adds JWT to protected requests","Pass"),
    ("api: reports server validation errors","Pass"),
    ("api: accepts empty successful responses","Pass"),
    ("broadcast: authenticated SDP connects","Pass"),
    ("broadcast: rejected start keeps existing stream","Pass"),
    ("broadcast: failed negotiation closes accepted session","Pass"),
], [CW-65,65])
h2("Appendix D: Supporting files and evidence")
tbl(["File or item","Content"],[
    ("README.md","Startup, roles, browser broadcast and test commands"),
    ("docs/architecture.md","Service architecture, APIs and security model"),
    ("docs/testing.md","Verification matrix, browser checks and limits"),
    ("docs/homepage.png","Home page screenshot"),
    ("docs/browser-studio.png","Direct broadcast creator studio screenshot"),
    ("docs/live-browser.png","Decoded HLS viewing screenshot"),
    ("docs/vod-browser.png","Private VOD browser playback screenshot"),
    ("docs/report/test-results.xml","JUnit-format output from the final frontend run"),
    ("docker-compose.yml, srs.conf","Local service and media configuration"),
], [188,CW-188])


OUT.parent.mkdir(parents=True,exist_ok=True)
Report(OUT).build(story)
print(OUT)
