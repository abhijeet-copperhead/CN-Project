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
const OUTNAME = "CCA_Report_LightDrop_Abhijeet_Sharma_1DT24IS003";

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
const LD = RES.lightdrop;
const CH = RES.chunks;
const CRC = RES.crc;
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
  centre([tr("LIGHTDROP – RELIABLE PACKET-BASED FILE TRANSFER OVER UDP WITH ERROR DETECTION AND RECOVERY",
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
  ["1", "Abstract", "s1"], ["1.1", "SDG theme"],
  ["2", "Introduction", "s2"], ["2.1", "Background"], ["2.2", "Why UDP needs help"], ["2.3", "System architecture"],
  ["3", "Objectives of the study", "s3"], ["3.1", "Specific objectives"], ["3.2", "Scope of the study"],
  ["4", "Problem statement", "s4"], ["4.1", "Ways to recover lost packets"], ["4.2", "Ways to detect damaged packets"],
  ["4.3", "What the system must do"],
  ["5", "Methodology", "s5"], ["5.1", "Splitting the file"], ["5.2", "Format of a packet"],
  ["5.3", "Finding damaged packets with CRC-32"], ["5.4", "Sending and recovering packets"],
  ["5.5", "Modules of the project"], ["5.6", "Flowcharts"],
  ["6", "Analysis", "s6"], ["6.1", "A transfer step by step"], ["6.2", "Sender and receiver in two terminals"],
  ["6.3", "How many packets are sent?"], ["6.4", "How long does a transfer take?"],
  ["6.5", "Effect of the packet size"], ["6.6", "How reliable is the CRC?"],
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
  ["IP", "Internet Protocol"],
  ["MTU", "Maximum Transmission Unit"],
  ["SDG", "Sustainable Development Goal"],
  ["SHA-256", "Secure Hash Algorithm, 256 bits"],
  ["TCP", "Transmission Control Protocol"],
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
  P("When a file is sent over a network, it is not sent in one piece. It is cut into many small packets, and each packet travels on its own. Some packets can be lost on the way and some can arrive with wrong bits. A good transfer program must notice both problems and repair them, so that the receiver gets exactly the same file."),
  P("**LightDrop** is a file transfer program that does this on top of UDP. UDP is fast but gives no promise of delivery. LightDrop cuts the file into numbered packets of 1024 bytes. Every packet carries a sequence number and a CRC-32 checksum. The receiver throws away every damaged packet. After all packets have been sent, it replies with a negative acknowledgement (NACK) that lists only the missing packet numbers. The sender sends these packets again until nothing is missing. At the end, a SHA-256 hash of the whole file proves that the copy is identical to the original."),
  P("To test the program under bad conditions, a lossy channel throws away or damages packets on purpose. A file of 1 MB (977 packets) always arrived correctly, even when half of all packets were lost. The number of packets sent was always close to the theoretical minimum N / (1 – q), which shows that only really missing packets are sent again. In 100,000 damaged test packets, the CRC found every single error. The program is written in Python and uses only the standard library."),
  new Paragraph({ spacing: { line: LINE }, alignment: AlignmentType.JUSTIFIED, children: [
    new TextRun({ text: "Keywords: ", bold: true, font: SERIF, size: 24 }),
    new TextRun({ text: "UDP, reliable data transfer, packets, sequence numbers, CRC-32, NACK, selective repeat, SHA-256", font: SERIF, size: 24 })] }),
  sub("1.1 SDG theme"),
  new Paragraph({ spacing: { line: LINE, after: 120 }, alignment: AlignmentType.LEFT, children: [
    new TextRun({ text: "SDG 9: Industry, Innovation and Infrastructure", bold: true, font: SERIF, size: 24 })] }),
  P("The United Nations Sustainable Development Goal 9 asks for reliable and resilient infrastructure and wider access to information and communication technology. Target 9.c aims at universal and affordable access to the Internet. Many networks, especially in rural areas and developing regions, are slow and lose many packets. LightDrop shows how a file can still be delivered completely and correctly over such a network. It sends again only the missing packets, so little bandwidth is wasted, and it checks every packet and the whole file, so the data can be trusted. In this way the project supports dependable digital infrastructure."),
  P("The project also relates to **SDG 4: Quality Education**. It is free, needs no extra software and shows every step of a reliable protocol, so it can be used to teach computer networks in schools and colleges."),
);

// 2 ---------------------------------------------------------------------
add(section(2, "Introduction"),
  sub("2.1 Background", true),
  P("The transport layer moves data from a program on one computer to a program on another computer [1], [2]. The Internet offers two transport protocols. TCP gives a reliable stream of bytes: everything arrives, in order and without errors [6]. UDP only sends single datagrams. It adds port numbers and a simple checksum, but it does not repeat lost datagrams and does not keep them in order [5]."),
  P("The network layer below works on a “best effort” basis. A router whose queue is full simply throws a packet away. A bit can also change on a noisy link, for example in Wi-Fi. A program that needs a complete file must therefore deal with lost and damaged packets itself, or it must use TCP."),
  sub("2.2 Why UDP needs help"),
  P("Imagine a file of 1 MB that is sent as 977 UDP datagrams. If only one datagram is lost, the file is broken, and the receiver does not even know which part is missing. If one bit is changed, the file looks complete but is wrong. To repair this, the program needs three things [1], [7]:"),
  bullet("**Sequence numbers**, so that the receiver knows where every packet belongs and which ones are missing."),
  bullet("**A checksum**, so that the receiver can find damaged packets and throw them away."),
  bullet("**Repeated sending**, so that missing packets are sent again until they arrive."),
  P("These three ideas are the basis of every reliable protocol, including TCP. LightDrop builds them in the program itself, so that each step can be seen, measured and explained."),
  sub("2.3 System architecture"),
  P("Fig. 1 shows the structure of LightDrop. The sender and the receiver are two separate programs. They exchange real UDP datagrams on port 9000 and can run in two terminals on one computer or on two computers in a local network. The sender sends META, DATA and DONE messages. The receiver answers with META_ACK, NACK and COMPLETE. For testing, a lossy channel inside the sender can throw away or damage packets on purpose."),
  ...figure("fig_architecture.png", "Architecture of LightDrop", 6.4),
);

// 3 ---------------------------------------------------------------------
add(section(3, "Objectives of the study"),
  P("The main objective is to build a file transfer program over UDP that always delivers an identical file, even when the network loses or damages packets, and to measure how well it works."),
  sub("3.1 Specific objectives"),
  bullet("To split a file into packets of a fixed size and give every packet a sequence number."),
  bullet("To design a packet header that fits into one Ethernet frame."),
  bullet("To find damaged packets with a CRC-32 checksum over the header and the data."),
  bullet("To recover lost and damaged packets by asking only for the missing ones (NACK)."),
  bullet("To check the complete file with a SHA-256 hash."),
  bullet("To create losses and bit errors on purpose and measure how many extra packets are needed."),
  bullet("To compare the measured values with a simple formula."),
  sub("3.2 Scope of the study"),
  P("LightDrop is a real network program. It sends real UDP datagrams, which can be seen with Wireshark. It works on one computer or between two computers in a local network. On one computer almost no packet is ever lost, so losses and bit errors are created on purpose by a small channel module. The amount of loss and damage can be chosen on the command line."),
  P("The project sends one file at a time from one sender to one receiver. Flow control, congestion control and encryption are not included. Python 3.10 or newer is needed and nothing has to be installed."),
);

// 4 ---------------------------------------------------------------------
add(section(4, "Problem statement"),
  P("A file of 1 MB, which is 977 packets of 1024 bytes, must be sent from one computer to another over UDP. Some packets are lost on the way, and some arrive with a wrong bit. The receiver must still get a file that is exactly the same as the original, byte for byte. At the same time the sender should not send much more than necessary, because every extra packet uses time and bandwidth."),
  sub("4.1 Ways to recover lost packets"),
  P("A protocol that repeats lost packets is called Automatic Repeat reQuest (ARQ) [1], [2]. Table 1 compares the three common types."),
  ...table("Ways to recover lost packets", ["Method", "Advantage", "Disadvantage"], [
    ["Stop-and-wait", "Very simple", "Slow, waits after every packet"],
    ["Go-Back-N", "Sends many packets at once", "Repeats all packets after a loss"],
    ["Selective repeat with NACK", "Repeats only missing packets", "Receiver must keep a list"],
  ], [34, 33, 33]),
  P("Stop-and-wait wastes time, because the sender waits for an answer after every packet. Go-Back-N sends many packets in a row, but after one loss it repeats that packet and all packets after it. Selective repeat sends again only the packets that are really missing. LightDrop uses selective repeat. The receiver reports the missing packets in one NACK message, as in the NORM protocol [9]."),
  sub("4.2 Ways to detect damaged packets"),
  ...table("Ways to detect damaged packets", ["Method", "Size", "Errors found"], [
    ["Parity bit", "1 bit", "Only an odd number of wrong bits"],
    ["Internet checksum (UDP, TCP)", "16 bits", "Most errors, but not swapped words"],
    ["CRC-32 (Ethernet)", "32 bits", "All bursts up to 32 bits, almost all others"],
  ], [34, 20, 46]),
  P("Table 2 shows that a CRC finds many more errors than a simple sum [8]. Ethernet uses the same CRC-32 for every frame. LightDrop therefore puts a CRC-32 into every packet."),
  sub("4.3 What the system must do"),
  bullet("Deliver a file that is identical to the original, also when packets are lost or damaged."),
  bullet("Find every damaged packet and never write it into the file."),
  bullet("Send again only the packets that are really missing."),
  bullet("Stop with a clear message if the receiver does not answer."),
  bullet("Work between two computers and not only on one computer."),
);

// 5 ---------------------------------------------------------------------
add(section(5, "Methodology"),
  P("The program was built in four steps: a packet format, a way to find damaged packets, a protocol to recover missing packets, and finally a check of the whole file."),
  sub("5.1 Splitting the file"),
  P("The sender reads the whole file and cuts it into pieces of 1024 bytes. The last piece can be shorter. Every piece gets a sequence number, starting with 0. A file of 1,000,000 bytes gives 977 pieces, because 976 × 1024 = 999,424 and the rest of 576 bytes goes into packet 976. An empty file is sent as one empty packet. The sender also calculates the SHA-256 hash of the whole file, which is sent to the receiver at the start."),
  sub("5.2 Format of a packet"),
  P("Every LightDrop packet has a header of 22 bytes, followed by up to 1450 bytes of data (Fig. 2). All numbers are written in network byte order. The largest packet is 1472 bytes. With the IP header (20 bytes) and the UDP header (8 bytes) it fits exactly into one Ethernet frame of 1500 bytes, so the IP layer never has to split it."),
  ...figure("fig_packet_format.png", "Format of a LightDrop Packet", 6.4),
  P("The two bytes “LD” and the version number help to recognise LightDrop packets. The session ID is a random number for each transfer, so that old packets from an earlier transfer are ignored. Table 3 lists the six message types."),
  ...table("Messages of LightDrop", ["Message", "Sender", "Contents"], [
    ["META", "Sender", "File name, size, packet size, SHA-256"],
    ["META_ACK", "Receiver", "Ready to receive"],
    ["DATA", "Sender", "One piece of the file, seq = its number"],
    ["DONE", "Sender", "All packets sent, what is missing?"],
    ["NACK", "Receiver", "Numbers of missing packets, up to 362"],
    ["COMPLETE", "Receiver", "All packets received, result of SHA-256"],
  ], [24, 20, 56]),
  sub("5.3 Finding damaged packets with CRC-32"),
  P("A cyclic redundancy check treats the bits of a packet as a long binary number and divides it by a fixed number, the generator polynomial [3], [8]. The remainder of 32 bits is the CRC. The sender calculates it over the header (with the CRC field set to zero) and the data, and writes it into the header. The receiver calculates it again. If the two values are different, at least one bit has changed and the packet is thrown away. The receiver does not try to repair it; it simply reports the packet as missing later."),
  P("Because the CRC also covers the header, a wrong bit in the sequence number is found as well. Without this, a damaged packet could be written to the wrong place in the file."),
  sub("5.4 Sending and recovering packets"),
  P("Fig. 3 shows a complete transfer. The sender first sends META until the receiver answers with META_ACK. Then it sends all DATA packets once, without waiting. After that it sends DONE. The receiver answers with a NACK that lists the missing numbers, or with COMPLETE when nothing is missing. The sender sends only the listed packets again and then asks again with DONE. If no answer comes within 0.5 seconds, the question is repeated. After 20 questions without an answer the sender stops with an error."),
  ...figure("fig_sequence.png", "Message Sequence with one Lost and one Damaged Packet", 5.2),
  P("In Fig. 3, DATA 1 is lost and DATA 3 arrives damaged. The receiver throws DATA 3 away, so after the first DONE both packets are missing. The NACK lists them, and the sender sends only these two packets again. After the second DONE the receiver has every packet, checks the SHA-256 hash and answers COMPLETE."),
  sub("5.5 Modules of the project"),
  P("Table 4 lists the files. The program has about 500 lines of Python without the tests."),
  ...table("Modules of the project", ["MODULE", "RESPONSIBILITY"], [
    ["lightdrop/packet.py", "Header format, CRC-32, splitting the file, NACK lists."],
    ["lightdrop/channel.py", "Loses or damages packets on purpose for testing."],
    ["lightdrop/sender.py", "Handshake, sending, resending, time-outs."],
    ["lightdrop/receiver.py", "CRC check, storing packets, NACK, SHA-256."],
    ["lightdrop/__main__.py", "Command line: send, receive and demo."],
    ["experiments.py", "Measurements used in this report."],
    ["tests/test_lightdrop.py", "10 automatic tests."],
  ], [45, 55]),
  sub("5.6 Flowcharts"),
  P("Fig. 4 shows the work of the sender and Fig. 5 the work of the receiver."),
  ...figure("fig_flow_lightdrop.png", "Flowchart of the Sender", 3.6),
  ...figure("fig_flow_receiver.png", "Flowchart of the Receiver", 3.9),
);

// 6 ---------------------------------------------------------------------
add(section(6, "Analysis"),
  sub("6.1 A transfer step by step", true),
  P("Fig. 6 shows the demonstration mode, which starts the sender and the receiver on one computer. A file of 500,000 bytes (489 packets) was sent with 20 % loss and 5 % damaged packets. The receiver needed four NACK rounds. In the first round 127 packets were missing, then 36, 10 and finally 4. All 23 damaged packets were found by the CRC, and the received file was identical to the original."),
  ...figure("fig_screen_lightdrop.png", "LightDrop Transfer with 20 % Loss", 5.8),
  sub("6.2 Sender and receiver in two terminals"),
  P("In normal use the receiver and the sender are started separately, as in Fig. 7. The receiver waits on UDP port 9000. The sender sends a file of 300,000 bytes with 10 % loss and 2 % damage. Two NACK rounds were enough. The receiver reports 4 damaged packets that it threw away and saves the file under the name received_photo.jpg. Between two computers only the IP address after --host changes."),
  ...figure("fig_screen_two.png", "Receiver and Sender in two Terminals", 5.8),
  sub("6.3 How many packets are sent?"),
  P("A packet is useless if it is lost (probability p) or if it arrives damaged (probability c). The share of useless packets is therefore q = p + (1 – p) · c. A packet must be sent again until it arrives, so on average one packet needs 1 / (1 – q) attempts. For N packets the expected number of sent packets is"),
  formula("S = N / (1 – q)"),
  ...table("Packets sent for a file of 977 packets", ["Loss", "Damaged", "Calculated S", "Measured", "NACK rounds", "File correct"],
    LD.map((r) => [pct(r.loss), pct(r.corrupt), expected(r), r.sent, r.rounds, r.ok ? "Yes" : "No"]),
    [14, 15, 18, 17, 18, 18], ["c", "c", "c", "c", "c", "c"]),
  P("Fig. 8 shows Table 5 as a line graph. The measured line follows the calculated line closely in every case. The small differences come from chance, because the losses are random. This shows that LightDrop sends again only what is really missing."),
  ...figure("fig_formula.png", "Calculated and Measured Packets Sent", 4.4),
  P("Fig. 9 compares all sent packets with the repeated ones. The red bars grow with the loss, while the file itself always stays 977 packets."),
  ...figure("fig_lightdrop.png", "Packets Sent and Repeated for Different Losses", 4.4),
  sub("6.4 How long does a transfer take?"),
  P("Fig. 10 shows the time for the same transfers. Without loss, 1 MB takes only a few hundredths of a second on one computer. With more loss the time grows much faster than the number of packets. The reason is the control messages: when a DONE or a NACK is lost, the sender waits 0.5 seconds before it asks again. At 50 % loss many of these messages are lost, and the waiting takes most of the 15.6 seconds."),
  ...figure("fig_time.png", "Time to Send a 1 MB File", 4.4),
  sub("6.5 Effect of the packet size"),
  P("The same 1 MB file was sent with four packet sizes, each time with 10 % loss and 2 % damage. Table 6 shows the results. Bytes on the wire include the 22-byte header of every packet."),
  ...table("Effect of the packet size (10 % loss, 2 % damage)", ["Packet size", "Packets", "Sent", "Header share", "Bytes on the wire", "File correct"],
    CH.map((r) => [`${r.chunk} B`, r.packets, r.sent, `${r.header_pct} %`, `${(r.sent * (r.chunk + 22) / 1e6).toFixed(2)} MB`, r.ok ? "Yes" : "No"]),
    [16, 15, 14, 17, 21, 17], ["c", "c", "c", "c", "c", "c"]),
  P("Small packets need many more headers and NACK entries: with 256 bytes the header is almost 8 % of every packet. Large packets need fewer headers. In this test the channel damages a packet with the same probability, whatever its size. On a real link a large packet has more bits that can change, so 1024 bytes is a good middle value and is used as the default."),
  sub("6.6 How reliable is the CRC?"),
  P("To test the CRC, 100,000 packets of 1024 bytes were damaged on purpose. In each group a different number of random bits was changed. Table 7 shows that every damaged packet was found. The automatic tests also change every single bit of a packet one after the other, and every change is found."),
  ...table("Damaged packets found by the CRC-32", ["Wrong bits per packet", "Packets tested", "Found by CRC", "Missed"],
    CRC.map((r) => [r.bits, r.tested.toLocaleString("en-US"), r.caught.toLocaleString("en-US"), r.tested - r.caught]),
    [31, 23, 23, 23], ["c", "c", "c", "c"]),
);

// 7 ---------------------------------------------------------------------
add(section(7, "Observations"),
  sub("7.1 Test results", true),
  P("The 10 automatic tests pass. Table 8 also lists the larger checks that were made for this report."),
  ...table("Test results", ["Test", "Result"], [
    ["10 automatic tests", "All passed"],
    ["Packet written and read again", "Same values"],
    ["Every single wrong bit in a packet", "Always found by the CRC"],
    ["100,000 packets with 1 to 32 wrong bits", "All found by the CRC"],
    ["1 MB file, 50 % loss, 10 % damage", "Identical file"],
    ["Largest packets (1450 bytes)", "Identical file"],
    ["Empty file", "Sent and received correctly"],
    ["Receiver not running", "Clear error message after retries"],
  ], [50, 50]),
  sub("7.2 Observations during use"),
  P("The number of NACK rounds grows slowly with the loss. Even at 50 % loss, 14 rounds were enough for 977 packets, because every round repairs most of the remaining gaps. The number of packets, however, grows exactly as the formula says. The extra traffic is therefore the price of the loss itself and not of the protocol."),
  P("The transfer time depends mostly on lost control messages and on the fixed time-out of 0.5 seconds. A shorter time-out would make the transfer faster on a local network, but on a slow network it would cause questions to be sent again too early. TCP solves this with a time-out that is measured during the transfer [6]."),
  P("The SHA-256 check at the end was never needed to find an error in the tests, because the CRC had already found every damaged packet. It is still useful as a final proof that the whole file, and not only every single packet, is correct."),
  sub("7.3 What is real and what is simulated"),
  P("The LightDrop packets are real UDP datagrams and can be seen with Wireshark on the loopback interface or on a local network. The sender and the receiver are separate programs and can run on two computers. Only the losses and the wrong bits are created by the program, because a local network almost never loses packets. Without the options --loss and --corrupt, LightDrop works like a normal transfer program."),
  sub("7.4 Limitations"),
  bullet("The sender sends all packets at once and has no flow control or congestion control."),
  bullet("The time-out is fixed at 0.5 seconds and does not adapt to the network."),
  bullet("The whole file is kept in memory, so very large files need much memory."),
  bullet("Packets are not encrypted or signed, so another program could send false packets."),
);

// 8 ---------------------------------------------------------------------
add(section(8, "Conclusion"),
  P("This project shows that a few simple rules make UDP as reliable as needed for a complete file. Sequence numbers tell the receiver what is missing, a CRC-32 finds damaged packets, and a NACK with the missing numbers lets the sender repeat only what is needed. A SHA-256 hash proves at the end that the copy is identical."),
  P("The measurements confirm the design. LightDrop delivered a correct file in every test, even when half of all packets were lost. The number of packets sent was always close to the minimum N / (1 – q), and the CRC found every one of 100,000 damaged packets."),
  sub("8.1 Learning outcomes"),
  bullet("UDP gives no promise of delivery, so reliability must be added above it."),
  bullet("Sequence numbers are needed to find missing packets and to put the file together."),
  bullet("A CRC finds damaged packets much better than a simple sum, and a hash checks the whole file."),
  bullet("Asking only for missing packets keeps the extra traffic close to the minimum."),
  bullet("Lost control messages and time-outs decide the transfer time at high loss."),
  sub("8.2 Applications"),
  P("The same ideas are used in many real protocols: TFTP for loading files onto network devices [4], QUIC in modern web browsers, and NACK-based protocols for sending files to many receivers. LightDrop is suitable for teaching and for sending files in a local network where a full TCP connection is not wanted."),
  sub("8.3 Future scope"),
  bullet("Adding flow control with a sliding window, so that a slow receiver is not overloaded."),
  bullet("Measuring the round-trip time and adapting the time-out, as TCP does."),
  bullet("Reading and writing the file in parts, so that very large files can be sent."),
  bullet("Adding encryption and sending one file to many receivers at once."),
  P("In conclusion, simple rules at both ends are enough to deliver a file over an unreliable network without a single wrong byte."),
);

// 9 ---------------------------------------------------------------------
const refs = [
  "J. F. Kurose and K. W. Ross, Computer Networking: A Top-Down Approach, 8th ed., Pearson, 2021.",
  "A. S. Tanenbaum and D. J. Wetherall, Computer Networks, 5th ed., Pearson Education, 2011.",
  "B. A. Forouzan, Data Communications and Networking, 5th ed., McGraw-Hill Education, 2013.",
  "K. Sollins, “The TFTP Protocol (Revision 2),” RFC 1350, IETF, 1992.",
  "J. Postel, “User Datagram Protocol,” RFC 768, IETF, 1980.",
  "W. Eddy, Ed., “Transmission Control Protocol (TCP),” RFC 9293, IETF, 2022.",
  "W. Stallings, Data and Computer Communications, 10th ed., Pearson, 2013.",
  "W. W. Peterson and D. T. Brown, “Cyclic codes for error detection,” Proceedings of the IRE, vol. 49, no. 1, pp. 228–235, 1961.",
  "B. Adamson, C. Bormann, M. Handley and J. Macker, “NACK-Oriented Reliable Multicast (NORM) Transport Protocol,” RFC 5740, IETF, 2009.",
];
add(section(9, "References"),
  ...refs.map((r, i) => new Paragraph({ spacing: { after: 100, line: 264 }, alignment: AlignmentType.LEFT,
    children: [new TextRun({ text: `[${i + 1}] ${r}`, font: SERIF, size: 24 })] })),
  sub("9.1 How to run the project"),
  P("Python 3.10 or newer is needed. Download the project from https://github.com/abhijeet-copperhead/CN-Project, open a terminal in the project folder and start the demonstration:", { align: AlignmentType.LEFT }),
  mono("python3 -m lightdrop demo --loss 0.2 --corrupt 0.05"),
  P("On Windows the command is “python” instead of “python3”. These steps show the main features:"),
  bullet("**Receiver:** run “python3 -m lightdrop receive --port 9000 --out downloads” in one terminal.", AlignmentType.LEFT),
  bullet("**Sender:** run “python3 -m lightdrop send file.pdf --host 127.0.0.1” in a second terminal.", AlignmentType.LEFT),
  bullet("**Two computers:** use the IP address of the receiver after “--host”.", AlignmentType.LEFT),
  bullet("**Bad network:** add “--loss 0.2 --corrupt 0.05” to the sender.", AlignmentType.LEFT),
  P("The automatic tests are started with “python3 -m unittest discover -s tests”, and the measurements of this report with “python3 experiments.py”.", { align: AlignmentType.LEFT }),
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
  title: "LightDrop - CCA Report",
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
