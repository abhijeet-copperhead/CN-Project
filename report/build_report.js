// Builds the CCA report (DSATM format).
//   cd report && npm install docx@9 && node build_report.js
// Page numbers in the contents tables come from page_numbers.json, which
// page_numbers.py writes after the DOCX has been converted to PDF.

const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
  AlignmentType, Footer, PageNumber, WidthType, BorderStyle, LevelFormat,
  HeadingLevel, VerticalAlign, PageBorderDisplay, PageBorderOffsetFrom,
} = require("docx");

const DIR = __dirname;
const FIG = path.join(DIR, "fig");
const RES = JSON.parse(fs.readFileSync(path.join(FIG, "results.json"), "utf8"));
const PN = fs.existsSync(path.join(DIR, "page_numbers.json"))
  ? JSON.parse(fs.readFileSync(path.join(DIR, "page_numbers.json"), "utf8")) : {};
const OUTNAME = "CCA_Report_SafeExit_LightDrop_Abhijeet_Sharma_1DT24IS003";

const STUDENT = "Abhijeet Sharma";
const USN = "1DT24IS003";

const SERIF = "Times New Roman";
const SANS = "Times New Roman";   // captions too: whole report in Times New Roman
const MONO = "Times New Roman";
const LINE = 336;                                   // about 1.4 lines
const PAGE = { width: 11906, height: 16838 };       // A4
const MARGIN = { top: 1134, bottom: 1134, left: 1134, right: 1134, footer: 560 };
const TEXT_W = PAGE.width - MARGIN.left - MARGIN.right;
const TABLE_W = TEXT_W - 300;

// ------------------------------------------------------------------ text
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0, m;
  const push = (t, extra = {}) => out.push(new TextRun({ text: t, font: SERIF, ...base, ...extra }));
  while ((m = re.exec(text))) {
    if (m.index > last) push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) push(t.slice(2, -2), { bold: true });
    else if (t.startsWith("`")) push(t.slice(1, -1), { font: MONO, size: (base.size || 24) - 2 });
    else push(t.slice(1, -1), { italics: true });
    last = m.index + t.length;
  }
  if (last < text.length) push(text.slice(last));
  return out;
}

const P = (text, o = {}) => new Paragraph({
  alignment: o.align ?? AlignmentType.JUSTIFIED,
  spacing: { line: LINE, after: o.after ?? 120, before: o.before ?? 0 },
  keepNext: o.keepNext,
  children: runs(text, { size: 24 }),
});

const bullet = (text, align = AlignmentType.JUSTIFIED) => new Paragraph({
  numbering: { reference: "bullets", level: 0 },
  alignment: align, spacing: { line: 300, after: 80 },
  children: runs(text, { size: 24 }),
});

const formula = (text) => new Paragraph({
  alignment: AlignmentType.CENTER, spacing: { before: 60, after: 120, line: LINE },
  children: runs(text, { size: 24, bold: true }),
});

const mono = (text) => new Paragraph({
  alignment: AlignmentType.CENTER, spacing: { before: 60, after: 120 },
  children: [new TextRun({ text, font: MONO, size: 24, bold: true })],
});

function section(num, title) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, pageBreakBefore: true, keepNext: true,
    alignment: AlignmentType.CENTER, spacing: { after: 100 },
    children: [new TextRun({ text: `${num}. ${title.toUpperCase()}`, bold: true, size: 29, font: SERIF, color: "000000" })],
  });
}

const sub = (text, first = false) => new Paragraph({
  heading: HeadingLevel.HEADING_2, keepNext: true,
  spacing: { before: first ? 60 : 260, after: 0 },
  children: [new TextRun({ text, bold: true, size: 25, font: SERIF, color: "000000" })],
});

// --------------------------------------------------------------- figures
const figures = [], tables = [];
function pngSize(f) { const b = fs.readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }

function figure(file, caption, widthIn) {
  figures.push(caption);
  const n = figures.length;
  const f = path.join(FIG, file);
  const { w, h } = pngSize(f);
  const wpx = widthIn * 96;
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 160, after: 60 }, keepNext: true,
      children: [new ImageRun({ type: "png", data: fs.readFileSync(f),
        transformation: { width: wpx, height: Math.round(wpx * h / w) },
        altText: { title: caption, description: caption, name: file } })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 160 },
      children: [new TextRun({ text: `Fig. ${n}. ${caption}`, font: SANS, size: 22 })],
    }),
  ];
}

const thin = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const borders = { top: thin, bottom: thin, left: thin, right: thin };

function cell(text, width, o = {}) {
  return new TableCell({
    borders, width: { size: width, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER,
    margins: { top: 45, bottom: 45, left: 100, right: 100 },
    children: [new Paragraph({
      alignment: o.align ?? AlignmentType.LEFT,
      children: runs(String(text), { size: o.size ?? 22, bold: o.bold || undefined }),
    })],
  });
}

// widths: relative; align: per column "l" | "c"
function table(caption, header, rows, widths, align = []) {
  tables.push(caption);
  const n = tables.length;
  const tot = widths.reduce((a, b) => a + b, 0);
  const cw = widths.map((w) => Math.floor(w * TABLE_W / tot));
  const al = (i) => (align[i] === "c" ? AlignmentType.CENTER : AlignmentType.LEFT);
  return [
    new Paragraph({ spacing: { before: 100, after: 0 }, keepNext: true, children: [] }),
    new Table({
      width: { size: cw.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: cw,
      alignment: AlignmentType.CENTER,
      rows: [
        new TableRow({ tableHeader: true, cantSplit: true,
          children: header.map((h, i) => cell(h, cw[i], { bold: true, align: al(i) })) }),
        ...rows.map((r) => new TableRow({ cantSplit: true,
          children: r.map((c, i) => cell(c, cw[i], { align: al(i) })) })),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 60, after: 160 },
      children: [new TextRun({ text: `Table ${n}. ${caption}`, font: SANS, size: 22 })],
    }),
  ];
}

// ============================================================== DATA
const conv = RES.convergence;
const LD = RES.lightdrop;
const pct = (x) => `${Math.round(x * 100)} %`;
const expected = (r) => {
  const q = r.loss + (1 - r.loss) * r.corrupt;
  return Math.round(977 / (1 - q));
};

// ============================================================== TITLE
const centre = (children, before = 0, after = 0, line = 276) => new Paragraph({
  alignment: AlignmentType.CENTER, spacing: { before, after, line }, children });
const tr = (text, o = {}) => new TextRun({ text, font: SERIF, size: 28, ...o });

const logo = pngSize(path.join(FIG, "dsatm_logo.png"));
const titlePage = [
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: 0 },
    children: [new ImageRun({ type: "png", data: fs.readFileSync(path.join(FIG, "dsatm_logo.png")),
      transformation: { width: 6.6 * 96, height: Math.round(6.6 * 96 * logo.h / logo.w) },
      altText: { title: "DSATM logo", description: "Dayananda Sagar Academy of Technology and Management", name: "logo" } })] }),
  centre([tr("COURSE: COMPUTER NETWORKS", { bold: true })], 1100),
  centre([tr("Course Code: ", { bold: true }), tr("BIS502")], 100),
  centre([tr("Continuous Comprehensive Assessment (CCA)", { bold: true })], 400),
  centre([tr("Report On", { bold: true })], 200),
  centre([tr("SAFEEXIT AND LIGHTDROP – BELLMAN-FORD EVACUATION ROUTING AND RELIABLE PACKET-BASED FILE TRANSFER",
    { bold: true, italics: true, underline: {}, color: "2F5496", size: 30 })], 500, 0, 380),
  centre([tr("Submitted by")], 1150),
  centre([tr(`${STUDENT} - ${USN}`)], 220),
  centre([tr("Submitted to")], 220),
  centre([tr("Course Handling Faculty")], 220),
  centre([tr("Dr. Vanajaroselin Chirchi")], 400),
  centre([tr("Professor")], 100),
  centre([tr("DEPARTMENT OF INFORMATION SCIENCE AND ENGINEERING", { bold: true, size: 30 })], 1300),
  centre([tr("2026-27", { bold: true })], 100),
];

// ======================================================== CONTENTS PAGES
const listHeading = (text, before = 0, pageBreakBefore = false) => new Paragraph({
  spacing: { before, after: 160 }, pageBreakBefore, keepNext: true,
  children: [new TextRun({ text, bold: true, underline: {}, size: 24, font: SERIF })],
});

const TOC = [
  ["1", "Abstract", "s1"],
  ["2", "Introduction", "s2"], ["2.1", "Background"], ["2.2", "System architecture"],
  ["3", "Objectives of the study", "s3"], ["3.1", "Specific objectives"], ["3.2", "Scope of the study"],
  ["4", "Problem statement", "s4"], ["4.1", "Ways to solve the two problems"], ["4.2", "What the system must do"],
  ["5", "Methodology", "s5"], ["5.1", "Signs as routers"], ["5.2", "Stopping routing loops"],
  ["5.3", "Format of a packet"], ["5.4", "Sending and recovering packets"], ["5.5", "Flowcharts"],
  ["5.6", "Modules of the project"],
  ["6", "Analysis", "s6"], ["6.1", "Routes on a normal day"], ["6.2", "When a fire breaks out"],
  ["6.3", "How fast do the signs agree?"], ["6.4", "Sending a file"], ["6.5", "What happens when packets are lost?"],
  ["7", "Observations", "s7"], ["7.1", "Test results"], ["7.2", "Observations during use"],
  ["7.3", "What is real and what is simulated"], ["7.4", "Limitations"],
  ["8", "Conclusion", "s8"], ["8.1", "Learning outcomes"], ["8.2", "Applications"], ["8.3", "Future scope"],
  ["9", "References", "s9"], ["9.1", "How to run the project"],
];

function tocTable() {
  const cw = [1300, TABLE_W - 1300 - 1700, 1700];
  const row = ([no, title, key]) => {
    const main = !!key;
    const page = PN[key || no] ?? "";
    return new TableRow({ cantSplit: true, children: [
      cell(no, cw[0], { align: AlignmentType.CENTER, bold: main }),
      cell(main ? title : `    ${title}`, cw[1], { bold: main }),
      cell(page, cw[2], { align: AlignmentType.CENTER, bold: main }),
    ] });
  };
  return new Table({
    width: { size: TABLE_W, type: WidthType.DXA }, columnWidths: cw, alignment: AlignmentType.CENTER,
    rows: [new TableRow({ tableHeader: true, children: [
      cell("SI NO.", cw[0], { align: AlignmentType.CENTER, bold: true }),
      cell("TOPICS", cw[1], { bold: true }),
      cell("PAGE NO", cw[2], { align: AlignmentType.CENTER, bold: true })] }),
    ...TOC.map(row)],
  });
}

function listTable(kind, items) {
  const cw = [1500, TABLE_W - 1500 - 1700, 1700];
  const r = (a, b, c, bold = false) => new TableRow({ cantSplit: true, children: [
    cell(a, cw[0], { align: AlignmentType.CENTER, bold }), cell(b, cw[1], { bold }),
    cell(c, cw[2], { align: AlignmentType.CENTER, bold })] });
  const pre = kind === "Figure" ? "fig" : "tab";
  return new Table({
    width: { size: TABLE_W, type: WidthType.DXA }, columnWidths: cw, alignment: AlignmentType.CENTER,
    rows: [r(`${kind} Nos.`, `${kind.toUpperCase()} NAME:`, "PAGE NO", true),
           ...items.map((t, i) => r(String(i + 1), t, PN[`${pre}${i + 1}`] ?? ""))],
  });
}

const ABBR = [
  ["ACK / NACK", "Acknowledgement / Negative Acknowledgement"],
  ["ARQ", "Automatic Repeat reQuest"],
  ["CRC", "Cyclic Redundancy Check"],
  ["DV", "Distance Vector"],
  ["MTU", "Maximum Transmission Unit"],
  ["RIP", "Routing Information Protocol"],
  ["SHA-256", "Secure Hash Algorithm, 256 bits"],
  ["UDP", "User Datagram Protocol"],
];

function abbrTable() {
  const cw = [2000, TABLE_W - 2000];
  return new Table({
    width: { size: TABLE_W, type: WidthType.DXA }, columnWidths: cw, alignment: AlignmentType.CENTER,
    rows: [new TableRow({ children: [cell("Short form", cw[0], { bold: true }), cell("Meaning", cw[1], { bold: true })] }),
           ...ABBR.map(([a, b]) => new TableRow({ children: [cell(a, cw[0]), cell(b, cw[1])] }))],
  });
}

// ============================================================== BODY
const body = [];
const add = (...xs) => xs.forEach((x) => (Array.isArray(x) ? body.push(...x) : body.push(x)));

// 1 ---------------------------------------------------------------------
add(section(1, "Abstract"),
  P("A network must answer two basic questions. Which way should data go? And how can we be sure that it arrived? This project uses both questions in two small programs."),
  P("**SafeExit** treats every emergency exit sign in a building as a router. The signs send their distances to their neighbours and use the Bellman-Ford algorithm, the same idea as the Routing Information Protocol. In this way every sign learns the shortest *safe* way to an exit and points in that direction. A fire switches a sign off, and smoke makes a corridor count as five times longer. The signs then find new routes on their own, without a central computer."),
  P("**LightDrop** sends a file over UDP. The file is cut into numbered packets, and every packet carries a CRC-32 checksum. The receiver throws away damaged packets and asks again only for the missing ones with a negative acknowledgement (NACK). At the end a SHA-256 hash checks the whole file."),
  P("Both programs are written in Python without additional packages. On a floor with 12 signs and 3 exits, the signs agree on all routes in 7 rounds. After a fire they need 9 rounds, while plain distance-vector routing needs up to 97 rounds. Every result was the same as a central Bellman-Ford calculation. LightDrop delivered a correct 1 MB file every time, even when half of all packets were thrown away."),
  new Paragraph({ spacing: { line: LINE }, alignment: AlignmentType.JUSTIFIED, children: [
    new TextRun({ text: "Keywords: ", bold: true, font: SERIF, size: 24 }),
    new TextRun({ text: "distance-vector routing, Bellman-Ford, count to infinity, UDP, CRC-32, selective repeat, NACK", font: SERIF, size: 24 })] }),
);

// 2 ---------------------------------------------------------------------
add(section(2, "Introduction"),
  sub("2.1 Background", true),
  P("Routers find paths through a network [1], [2]. In distance-vector routing a router knows only its direct neighbours. It tells them how far it is from every destination, and they tell it the same. From these lists every router calculates its best next step [3]. RIP works in this way [4]."),
  P("Normal exit signs always point the same way, even when the corridor behind them is on fire. If signs could talk to their neighbours, they would form a small network. The exits are the destinations and the corridors are the links. Finding the best way out is then a routing problem."),
  P("The second problem is delivery. UDP sends single datagrams and gives no promise [5]. A datagram can be lost or damaged on the way. TCP solves this inside the operating system [6]. LightDrop solves it in the program itself, with sequence numbers, a checksum and repeated packets."),
  sub("2.2 System architecture"),
  P("Fig. 1 shows the two parts of the project. Both are started from the command line. SafeExit runs all signs in one program, but each sign only uses the messages of its neighbours. LightDrop has a sender and a receiver, which exchange real UDP datagrams on port 9000. They can run in two terminals or on two computers."),
  ...figure("fig_architecture.png", "Architecture of SafeExit and LightDrop", 6.3),
);

// 3 ---------------------------------------------------------------------
add(section(3, "Objectives of the study"),
  P("The main objective is to use two central ideas of computer networks, routing and reliable delivery, on problems that can be seen and checked."),
  sub("3.1 Specific objectives"),
  bullet("To make every exit sign a router that knows only its own corridors."),
  bullet("To find the shortest safe way to an exit with the Bellman-Ford algorithm."),
  bullet("To change the routes automatically when fire or smoke is reported."),
  bullet("To show the count-to-infinity problem and to remove it."),
  bullet("To design a packet with a sequence number and a CRC-32 checksum."),
  bullet("To recover lost and damaged packets by asking only for the missing ones."),
  bullet("To measure how many extra packets are needed when the network loses data."),
  sub("3.2 Scope of the study"),
  P("SafeExit is a simulation. The signs exchange their messages in rounds inside one program, and the user enters the fire and smoke. The routing rules are the same that a real sign would use. The floor plan is a JSON file, so other buildings can be tested."),
  P("LightDrop is a real network program. It works on one computer or between two computers in a local network. Losses and damaged packets are created on purpose, because on one computer almost nothing is lost. Security, flow control and buildings with several floors are not included. Python 3.10 or newer is needed and nothing has to be installed."),
);

// 4 ---------------------------------------------------------------------
add(section(4, "Problem statement"),
  P("An office floor has 12 signs, 3 exits and 20 corridors. On a normal day every sign should point to its nearest exit. Now a fire starts at two signs, S8 and S10. Two of the three exits can no longer be reached. A fixed sign would still send people towards the fire. The signs must find the new way to Exit A themselves, and they must do it quickly."),
  P("The second task is to send a file of 1 MB, which is 977 packets of 1024 bytes, over UDP. Some packets are lost and some arrive with a wrong bit. The receiver must still get exactly the same file."),
  sub("4.1 Ways to solve the two problems"),
  ...table("Ways to guide people to an exit", ["Method", "Advantage", "Disadvantage"], [
    ["Fixed signs", "Simple, no power needed", "Can point towards a fire"],
    ["One central computer", "Sees the whole building", "Fails if it or its cables burn"],
    ["Signs as distance-vector routers", "No centre, each sign decides", "Needs a few rounds to agree"],
  ], [34, 33, 33]),
  ...table("Ways to recover lost packets", ["Method", "Advantage", "Disadvantage"], [
    ["Stop-and-wait", "Very simple", "Slow, waits after every packet"],
    ["Go-Back-N", "Sends many packets at once", "Repeats all packets after a loss"],
    ["Selective repeat with NACK", "Repeats only missing packets", "Receiver must keep a list"],
  ], [34, 33, 33]),
  P("Tables 1 and 2 show why the last method in each table was chosen. Signs that decide together keep working when one of them is lost. Asking only for missing packets keeps the number of extra packets small."),
  sub("4.2 What the system must do"),
  bullet("Point every sign to the nearest exit that can still be reached safely."),
  bullet("Never send people through a sign that is on fire."),
  bullet("Show “no safe exit” when a sign is cut off."),
  bullet("Detect every damaged packet and deliver a file that is identical to the original."),
);

// 5 ---------------------------------------------------------------------
add(section(5, "Methodology"),
  P("Both programs follow the same plan: first a clear model, then simple rules for each node, and finally a check against a known correct answer."),
  sub("5.1 Signs as routers"),
  P("The floor is a graph. Signs and exits are nodes, and corridors are links with their length in metres. Every sign keeps a table with three values for each exit: the distance, the next sign and the full path. In every round each sign sends this table to its neighbours. Then it calculates the Bellman-Ford equation [3], [7]:"),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 120, line: LINE },
    children: [["D", {}], ["x", { subScript: true }], ["(exit) = min over neighbours v of [ c(x, v) + D", {}],
               ["v", { subScript: true }], ["(exit) ]", {}]]
      .map(([text, o]) => new TextRun({ text, font: SERIF, size: 24, bold: true, ...o })) }),
  P("Here c(x, v) is the length of the corridor to the neighbour v. An exit always has the distance 0 to itself. When no table changes in a round, the signs have agreed and each sign shows an arrow to its next sign. Hazards only change the link costs. A sign on fire stops sending and its corridors get the cost infinity. A smoky corridor counts five times its length."),
  sub("5.2 Stopping routing loops"),
  P("When an exit is cut off, two signs can each believe that the other still has a way out. They then increase their distance a little in every round. This is the count-to-infinity problem [1]. Three rules stop it:"),
  bullet("**Poisoned reverse:** a sign tells its next sign that its distance is infinite."),
  bullet("**Maximum cost:** a distance of 1000 m or more counts as unreachable, like 16 hops in RIP."),
  bullet("**Loop guard:** each message carries its path, and a sign refuses a path that already contains itself."),
  sub("5.3 Format of a packet"),
  P("Every LightDrop packet has a header of 22 bytes, followed by up to 1450 bytes of data (Fig. 2). The largest packet is 1472 bytes. With the IP and UDP headers it fits into one Ethernet frame of 1500 bytes. The CRC-32 is calculated over the header and the data, so a wrong bit anywhere is found [8]."),
  ...figure("fig_packet_format.png", "Format of a LightDrop Packet", 6.4),
  ...table("Messages of LightDrop", ["Message", "Sender", "Contents"], [
    ["META", "Sender", "File name, size, packet size, SHA-256"],
    ["META_ACK", "Receiver", "Ready to receive"],
    ["DATA", "Sender", "One piece of the file, seq = its number"],
    ["DONE", "Sender", "All packets sent, what is missing?"],
    ["NACK", "Receiver", "Numbers of missing packets, up to 362"],
    ["COMPLETE", "Receiver", "All packets received, result of SHA-256"],
  ], [24, 20, 56]),
  sub("5.4 Sending and recovering packets"),
  P("The sender first sends META until the receiver answers. Then it sends all DATA packets once, without waiting. After that it sends DONE. The receiver answers with a NACK that lists the missing numbers, or with COMPLETE. The sender repeats only the listed packets and asks again. If no answer comes within 0.5 seconds, the question is sent again. A packet with a wrong CRC is simply thrown away and is later reported as missing [9]."),
  sub("5.5 Flowcharts"),
  P("Fig. 3 shows one sign during the routing rounds. Fig. 4 shows the sender of LightDrop. Repeated messages are drawn only once to keep the drawings simple."),
  ...figure("fig_flow_safeexit.png", "Flowchart of the Routing Rounds of a Sign", 4.6),
  ...figure("fig_flow_lightdrop.png", "Flowchart of a LightDrop Transfer", 4.4),
  sub("5.6 Modules of the project"),
  P("Table 4 lists the files. The program has about 900 lines of Python without the tests."),
  ...table("Modules of the project", ["MODULE", "RESPONSIBILITY"], [
    ["safeexit/building.py", "Reads the floor plan, neighbours, compass direction."],
    ["safeexit/router.py", "Sign router, rounds of messages, fire and smoke."],
    ["safeexit/bellman_ford.py", "Central Bellman-Ford, used only for checking."],
    ["safeexit/__main__.py", "Command line, map with arrows, result table."],
    ["lightdrop/packet.py", "Header, CRC-32, splitting the file."],
    ["lightdrop/channel.py", "Loses or damages packets on purpose."],
    ["lightdrop/sender.py, receiver.py", "Both ends of the transfer, NACK and SHA-256."],
    ["tests/", "12 automatic tests."],
  ], [45, 55]),
);

// 6 ---------------------------------------------------------------------
const scen = ["Fire at S6", "Fire at S10", "Fire at S10 and S8", "Fire at S1 and S10"];
const modes = Object.keys(conv);
add(section(6, "Analysis"),
  sub("6.1 Routes on a normal day", true),
  P("At the start only the exits know a distance. After 7 rounds and 280 messages no table changes any more. Fig. 5 shows the result. S1 points to Exit A at 10 m, S8 to Exit B at 15 m and S10 to Exit C at 15 m. Every sign uses its nearest exit."),
  ...figure("fig_floor_normal.png", "Routes of all Signs on a Normal Day", 5.0),
  sub("6.2 When a fire breaks out"),
  P("Now S8 and S10 are on fire. Exit B and Exit C can no longer be reached, so all signs must lead to Exit A. Fig. 6 shows the new arrows. S12 pointed north to Exit B before. Now it points west, and the way is S12, S11, S7, S3, S2, S1 to Exit A with 85 m. No path goes through a burning sign."),
  ...figure("fig_floor_fire.png", "Routes after a Fire at S8 and S10", 5.0),
  P("Fig. 7 shows the output of the program for the same case. The last line compares every distance with a central Bellman-Ford calculation."),
  ...figure("fig_screen_safeexit.png", "Output of SafeExit after the Fire", 6.4),
  sub("6.3 How fast do the signs agree?"),
  P("The same fires were tested with and without the rules of section 5.2. Table 5 and Fig. 8 show the number of rounds."),
  ...table("Rounds needed after a fire", ["Fire", "Plain distance vector", "Poisoned reverse", "With loop guard"],
    scen.map((s, i) => [s, ...modes.map((m) => conv[m][i])]), [31, 23, 23, 23], ["l", "c", "c", "c"]),
  ...figure("fig_convergence.png", "Rounds Needed with Different Loop Rules", 5.0),
  P("A fire at S6 removes one sign, but every exit can still be reached, so every method needs only 3 or 4 rounds. When an exit is lost, plain distance-vector routing counts to infinity. Signs point at each other for 66 to 97 rounds while their distances slowly grow to 1000 m. During this time people could be sent in circles. Poisoned reverse helps only when the loop has two signs. With the loop guard the signs always agree after 9 rounds."),
  sub("6.4 Sending a file"),
  P("Fig. 9 shows a demonstration with a file of 500,000 bytes, 20 % loss and 5 % damaged packets. The receiver needed four NACK rounds. In the first round 127 packets were missing, in the last only 4. All 23 damaged packets were found by the CRC, and the file was identical."),
  ...figure("fig_screen_lightdrop.png", "LightDrop Transfer with 20 % Loss", 5.6),
  sub("6.5 What happens when packets are lost?"),
  P("A packet is useless if it is lost (probability p) or if it arrives damaged (probability c). The share of useless packets is therefore q = p + (1 – p) · c. A packet must be sent again until it arrives, so on average one packet needs 1 / (1 – q) attempts. For N packets the expected number of sent packets is"),
  formula("S = N / (1 – q)"),
  ...table("Packets sent for a file of 977 packets", ["Loss", "Damaged", "Calculated S", "Measured", "NACK rounds", "File correct"],
    LD.map((r) => [pct(r.loss), pct(r.corrupt), expected(r), r.sent, r.rounds, r.ok ? "Yes" : "No"]),
    [14, 15, 18, 17, 18, 18], ["c", "c", "c", "c", "c", "c"]),
  P("The measured values in Table 6 are close to the formula. This shows that LightDrop repeats only what is really missing. Fig. 10 compares all packets with the repeated ones."),
  ...figure("fig_lightdrop.png", "Packets Sent and Repeated for Different Losses", 4.6),
);

// 7 ---------------------------------------------------------------------
add(section(7, "Observations"),
  sub("7.1 Test results", true),
  P("The 12 automatic tests pass. Table 7 also lists the larger checks that were made for this report."),
  ...table("Test results", ["Test", "Result"], [
    ["12 automatic tests", "All passed"],
    ["Normal routes on the office floor", "Every sign uses its nearest exit"],
    ["40 random cases of fire and smoke", "All equal to central Bellman-Ford"],
    ["A sign closed in by fire", "Shows “no safe exit”"],
    ["Every single wrong bit in a packet", "Always found by the CRC"],
    ["1 MB file, 50 % loss, 10 % damage", "Identical file"],
    ["Empty file", "Sent and received correctly"],
    ["Receiver not running", "Clear error message after retries"],
  ], [50, 50]),
  sub("7.2 Observations during use"),
  P("The good news of a shorter route spreads in a few rounds, but the bad news of a lost exit spreads slowly. This was the most important result of SafeExit. In an emergency the speed of bad news matters most, so the loop guard is necessary and not only a small improvement."),
  P("In LightDrop the transfer time grows quickly at high loss. The reason is not the data but the control messages. When DONE or NACK is lost, the sender waits 0.5 seconds. At 50 % loss these waits take most of the 15.6 seconds."),
  sub("7.3 What is real and what is simulated"),
  P("The LightDrop packets are real UDP datagrams and can be seen with Wireshark on the loopback interface. Only the losses and wrong bits are created by the program. In SafeExit the signs, the building and the fire are simulated, and the messages are passed inside one program. The routing rules themselves are complete."),
  sub("7.4 Limitations"),
  bullet("SafeExit uses rounds in which all signs send at the same time. Real signs would send at different moments."),
  bullet("The building has only one floor, and stairs or lifts are not modelled."),
  bullet("LightDrop has no flow control and a fixed timeout of 0.5 seconds."),
  bullet("Messages are not protected, so a false sign or a false sender could give wrong data."),
);

// 8 ---------------------------------------------------------------------
add(section(8, "Conclusion"),
  P("This project shows that two ideas from computer networks work outside their usual place. Exit signs that act as distance-vector routers find the shortest safe way out and change it when a fire starts. A few rules for each packet make UDP as reliable as needed for a complete file."),
  P("The example shows the value of good loop rules. Without them the signs needed up to 97 rounds after a fire; with the loop guard they needed 9. LightDrop sent only a little more than the calculated minimum and delivered a correct file even at 50 % loss."),
  sub("8.1 Learning outcomes"),
  bullet("The Bellman-Ford equation can be calculated by every node with only local information."),
  bullet("Distance-vector routing learns good news fast and bad news slowly."),
  bullet("Poisoned reverse stops only loops of two nodes; a path in the message stops all loops."),
  bullet("A CRC finds damaged packets, and a hash checks the whole file."),
  bullet("Asking only for missing packets keeps the extra traffic close to the minimum."),
  sub("8.2 Applications"),
  P("SafeExit can guide people in offices, malls, hospitals and hostels. The same idea fits other networks of small devices, for example sensors in a factory. LightDrop is suitable for teaching and for sending files in a local network where a full TCP connection is not wanted."),
  sub("8.3 Future scope"),
  bullet("Running SafeExit on small boards such as ESP32 with smoke sensors and a wireless mesh."),
  bullet("Adding the number of people in a corridor to its cost, so that exits are used evenly."),
  bullet("Supporting buildings with several floors."),
  bullet("Adding flow control, an adaptive timeout and encryption to LightDrop."),
  P("In conclusion, simple rules at each node are enough to guide people safely out of a building and to deliver a file without a single wrong byte."),
);

// 9 ---------------------------------------------------------------------
const refs = [
  "J. F. Kurose and K. W. Ross, Computer Networking: A Top-Down Approach, 8th ed., Pearson, 2021.",
  "A. S. Tanenbaum and D. J. Wetherall, Computer Networks, 5th ed., Pearson Education, 2011.",
  "R. Bellman, “On a routing problem,” Quarterly of Applied Mathematics, vol. 16, no. 1, pp. 87–90, 1958.",
  "G. Malkin, “RIP Version 2,” RFC 2453, IETF, 1998.",
  "J. Postel, “User Datagram Protocol,” RFC 768, IETF, 1980.",
  "W. Eddy, Ed., “Transmission Control Protocol (TCP),” RFC 9293, IETF, 2022.",
  "B. A. Forouzan, Data Communications and Networking, 5th ed., McGraw-Hill Education, 2013.",
  "W. W. Peterson and D. T. Brown, “Cyclic codes for error detection,” Proceedings of the IRE, vol. 49, no. 1, pp. 228–235, 1961.",
  "B. Adamson, C. Bormann, M. Handley and J. Macker, “NACK-Oriented Reliable Multicast (NORM) Transport Protocol,” RFC 5740, IETF, 2009.",
];
add(section(9, "References"),
  ...refs.map((r, i) => new Paragraph({ spacing: { after: 100, line: 264 }, alignment: AlignmentType.LEFT,
    children: [new TextRun({ text: `[${i + 1}] ${r}`, font: SERIF, size: 24 })] })),
  sub("9.1 How to run the project"),
  P("Python 3.10 or newer is needed. Download the project from https://github.com/abhijeet-copperhead/CN-Project, open a terminal in the project folder and start SafeExit:", { align: AlignmentType.LEFT }),
  mono("python3 -m safeexit --live --fire S10,S8"),
  P("On Windows the command is “python” instead of “python3”. These steps show the main features:"),
  bullet("**Routing:** run \u201cpython3 -m safeexit\u201d, then add \u201c--fire S6\u201d or \u201c--smoke S3-S4\u201d."),
  bullet("**Loops:** add \u201c--no-loop-guard\u201d to see the count-to-infinity problem."),
  bullet("**Transfer:** run \u201cpython3 -m lightdrop demo --loss 0.2 --corrupt 0.05\u201d."),
  bullet("**Two computers:** start \u201cpython3 -m lightdrop receive\u201d on one computer and \u201cpython3 -m lightdrop send file.pdf --host <IP>\u201d on the other.", AlignmentType.LEFT),
  P("The automatic tests are started with “python3 -m unittest discover -s tests”."),
);

// ======================================================== ASSEMBLE
const front = [
  listHeading("TABLE OF CONTENTS:", 0, true), tocTable(),
  listHeading("TABLE OF FIGURES:", 0, true), listTable("Figure", figures),
  listHeading("LIST OF TABLES:", 360), listTable("Table", tables),
  listHeading("ABBREVIATIONS:", 360), abbrTable(),
];

const border = { style: BorderStyle.SINGLE, size: 48, color: "000000", space: 24 };
const doc = new Document({
  creator: STUDENT,
  title: "SafeExit and LightDrop - CCA Report",
  styles: {
    default: {
      document: { run: { font: SERIF, size: 24 } },
      heading1: { run: { font: SERIF, size: 29, bold: true, color: "000000" } },
      heading2: { run: { font: SERIF, size: 25, bold: true, color: "000000" } },
    },
  },
  numbering: { config: [{ reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•",
    alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 360 } } } }] }] },
  sections: [{
    properties: {
      page: {
        size: PAGE, margin: MARGIN, pageNumbers: { start: 1 },
        borders: {
          pageBorders: { display: PageBorderDisplay.ALL_PAGES, offsetFrom: PageBorderOffsetFrom.PAGE },
          pageBorderTop: border, pageBorderBottom: border, pageBorderLeft: border, pageBorderRight: border,
        },
      },
    },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], font: SERIF, size: 22, color: "4F81BD" })] })] }) },
    children: [...titlePage, ...front, ...body],
  }],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(path.join(DIR, `${OUTNAME}.docx`), buf);
  console.log(`wrote ${OUTNAME}.docx (${figures.length} figures, ${tables.length} tables)`);
});
