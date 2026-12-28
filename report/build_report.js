// Builds report/CN_Project_Report.docx
//   npm install docx@9 && node report/build_report.js
// Page numbers for the table of contents are read from report/toc_pages.json
// (written by a second pass after converting to PDF, see README).

const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
  AlignmentType, PageBreak, Footer, PageNumber, NumberFormat, WidthType,
  BorderStyle, ShadingType, TabStopType, LeadingType, LevelFormat, HeadingLevel,
} = require("docx");

const DIR = __dirname;
const FIG = path.join(DIR, "fig");
const RES = JSON.parse(fs.readFileSync(path.join(FIG, "results.json"), "utf8"));
const TOC = fs.existsSync(path.join(DIR, "toc_pages.json"))
  ? JSON.parse(fs.readFileSync(path.join(DIR, "toc_pages.json"), "utf8")) : {};

const FONT = "Times New Roman";
const MONO = "Courier New";
const LINE = 360;                    // 1.5 line spacing
// A4, margins: left 1.5", others 1" -> text width 5.77"
const PAGE = { width: 11906, height: 16838 };
const MARGIN = { top: 1440, bottom: 1440, left: 2160, right: 1440, footer: 708 };
const TEXT_W = PAGE.width - MARGIN.left - MARGIN.right;   // 8306 twips

// ------------------------------------------------------------ text helpers
function runs(text, base = {}) {
  // **bold**, *italic*, `code`
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    const t = m[0];
    if (t.startsWith("**")) out.push(new TextRun({ text: t.slice(2, -2), bold: true, font: FONT, ...base }));
    else if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), font: MONO, size: 22, ...base }));
    else out.push(new TextRun({ text: t.slice(1, -1), italics: true, font: FONT, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, ...base }));
  return out;
}

const P = (text, o = {}) => new Paragraph({
  children: runs(text, { size: 24 }),
  alignment: o.align ?? AlignmentType.JUSTIFIED,
  spacing: { line: LINE, after: o.after ?? 120, before: o.before ?? 0 },
  indent: o.indent,
});

const blank = (n = 1) => Array.from({ length: n }, () => new Paragraph({ children: [new TextRun({ text: "", font: FONT })] }));

const centre = (text, size, bold = false, after = 120, o = {}) => new Paragraph({
  alignment: AlignmentType.CENTER,
  spacing: { after, line: o.line ?? 276 },
  children: [new TextRun({ text, size, bold, font: FONT, allCaps: o.caps, italics: o.italics })],
});

let figNo = 0, tabNo = 0;
const figures = [], tables = [];

function chapter(num, title) {
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { after: 60 },
      pageBreakBefore: true, keepNext: true,
      children: [new TextRun({ text: `CHAPTER ${num}`, bold: true, size: 32, font: FONT })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 240 },
      children: [new TextRun({ text: title.toUpperCase(), bold: true, size: 32, font: FONT })],
    }),
  ];
}

function unnumbered(title, pageBreak = true) {
  return [
    new Paragraph({
      heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { after: 360 },
      pageBreakBefore: pageBreak,
      children: [new TextRun({ text: title.toUpperCase(), bold: true, size: 32, font: FONT })],
    }),
  ];
}

const H2 = (t) => new Paragraph({
  heading: HeadingLevel.HEADING_2, spacing: { before: 180, after: 80, line: LINE }, keepNext: true,
  children: [new TextRun({ text: t, bold: true, size: 28, font: FONT })],
});
const H3 = (t) => new Paragraph({
  heading: HeadingLevel.HEADING_3, spacing: { before: 120, after: 60, line: LINE }, keepNext: true,
  children: [new TextRun({ text: t, bold: true, size: 24, font: FONT })],
});

const bullet = (t) => new Paragraph({
  numbering: { reference: "bullets", level: 0 },
  alignment: AlignmentType.JUSTIFIED, spacing: { line: LINE, after: 40 },
  children: runs(t, { size: 24 }),
});
const numbered = (t, ref = "nums") => new Paragraph({
  numbering: { reference: ref, level: 0 },
  alignment: AlignmentType.JUSTIFIED, spacing: { line: LINE, after: 40 },
  children: runs(t, { size: 24 }),
});

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function figure(file, caption, widthIn = 5.6) {
  figNo += 1;
  figures.push(`Figure ${figNo}: ${caption}`);
  const f = path.join(FIG, file);
  const { w, h } = pngSize(f);
  const wpx = widthIn * 96;
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
      children: [new ImageRun({ type: "png", data: fs.readFileSync(f),
        transformation: { width: wpx, height: Math.round(wpx * h / w) },
        altText: { title: caption, description: caption, name: file } })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [new TextRun({ text: `Figure ${figNo}: `, bold: true, size: 22, font: FONT }),
                 new TextRun({ text: caption, size: 22, font: FONT })],
    }),
  ];
}

const border = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const borders = { top: border, bottom: border, left: border, right: border };

function table(caption, header, rows, widths) {
  tabNo += 1;
  tables.push(`Table ${tabNo}: ${caption}`);
  const total = widths.reduce((a, b) => a + b, 0);
  const scale = TEXT_W / total;
  const cw = widths.map((w) => Math.floor(w * scale));
  const cell = (t, i, head) => new TableCell({
    borders, width: { size: cw[i], type: WidthType.DXA },
    shading: head ? { fill: "D9D9D9", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 40, bottom: 40, left: 90, right: 90 },
    children: [new Paragraph({
      alignment: head || i > 0 ? AlignmentType.CENTER : AlignmentType.LEFT,
      children: runs(String(t), { size: 21, bold: head || undefined }),
    })],
  });
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 160, after: 80 }, keepNext: true,
      children: [new TextRun({ text: `Table ${tabNo}: `, bold: true, size: 22, font: FONT }),
                 new TextRun({ text: caption, size: 22, font: FONT })],
    }),
    new Table({
      width: { size: cw.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: cw,
      alignment: AlignmentType.CENTER,
      rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => cell(h, i, true)) }),
             ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, i, false)) }))],
    }),
    new Paragraph({ spacing: { after: 120 }, children: [] }),
  ];
}

function code(lines, size = 18) {
  return lines.map((l, i) => new Paragraph({
    spacing: { line: 240, after: 0, before: i === 0 ? 80 : 0 },
    shading: { fill: "F2F2F2", type: ShadingType.CLEAR, color: "auto" },
    indent: { left: 200, right: 200 },
    keepLines: true, keepNext: i < lines.length - 1,
    children: [new TextRun({ text: l.length ? l : " ", font: MONO, size })],
  })).concat([new Paragraph({ spacing: { after: 120 }, children: [] })]);
}

// --------------------------------------------------------- data from runs
const conv = RES.convergence;
const LD = RES.lightdrop;

// ============================================================== CONTENT
const titlePage = [
  ...blank(2),
  centre("A PROJECT REPORT", 28, true, 120),
  centre("ON", 24, false, 240),
  centre("SAFEEXIT AND LIGHTDROP", 36, true, 120),
  centre("Bellman-Ford Evacuation Routing and Reliable", 28, true, 60),
  centre("Packet-Based File Transfer", 28, true, 480),
  centre("Submitted in partial fulfilment of the requirements of the course", 24, false, 60, { italics: true }),
  centre("COMPUTER NETWORKS", 28, true, 600),
  centre("Submitted by", 24, false, 120),
  centre("[Student Name]", 26, true, 60),
  centre("Roll No.: [Roll Number]", 24, false, 480),
  centre("Under the guidance of", 24, false, 120),
  centre("[Guide Name]", 26, true, 60),
  centre("[Designation], Department of Computer Science and Engineering", 24, false, 840),
  centre("DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING", 24, true, 60),
  centre("[INSTITUTE NAME]", 26, true, 60),
  centre("[City] - December 2026", 24, false, 0),
];

const certificate = [
  ...unnumbered("Certificate", true),
  P("This is to certify that the project report entitled **“SafeExit and LightDrop: Bellman-Ford Evacuation Routing and Reliable Packet-Based File Transfer”** submitted by **[Student Name]** (Roll No. [Roll Number]) is a record of bona fide work carried out under my supervision as part of the Computer Networks course in the Department of Computer Science and Engineering, [Institute Name], during the academic year 2026–27."),
  P("The work presented in this report has not been submitted elsewhere for any other degree or course credit."),
  ...blank(4),
  new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W }],
    children: [new TextRun({ text: "[Guide Name]", bold: true, font: FONT, size: 24 }),
               new TextRun({ text: "\t[Head of Department]", bold: true, font: FONT, size: 24 })],
  }),
  new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W }],
    children: [new TextRun({ text: "Project Guide", font: FONT, size: 24 }),
               new TextRun({ text: "\tHead, Department of CSE", font: FONT, size: 24 })],
  }),
  ...blank(2),
  P("Date: ____________          Place: ____________", { align: AlignmentType.LEFT }),
];

const ack = [
  ...unnumbered("Acknowledgement", false),
  P("I would like to express my sincere gratitude to my project guide, **[Guide Name]**, for the guidance, encouragement and constructive feedback provided throughout this project. I am also thankful to the Head of the Department and all faculty members of the Department of Computer Science and Engineering, [Institute Name], for providing the facilities and a learning environment that made this work possible."),
  P("Finally, I thank my classmates and family for their constant support and motivation."),
  new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 480 },
    children: [new TextRun({ text: "[Student Name]", bold: true, font: FONT, size: 24 })] }),
];

const abstract = [
  ...unnumbered("Abstract"),
  P("This report presents two small but complete systems that apply core Computer Networks concepts to practical problems. The first, **SafeExit**, treats every emergency exit sign in a building as a router. Signs exchange distance vectors with their neighbours and run the distributed Bellman-Ford algorithm, the same principle used by the Routing Information Protocol (RIP), so that each sign points occupants along the shortest *safe* path to the nearest exit. Fire makes a node unusable and smoke increases the cost of a corridor; the signs re-converge automatically without any central controller. Poisoned reverse, a maximum-cost ceiling and a path-based loop guard are used to defeat the count-to-infinity problem. On a test floor with 12 signs and 3 exits, the network converges in 7 rounds from a cold start and re-routes around a fire in 4–9 rounds, compared with up to 97 rounds for plain distance-vector routing. Every result is verified against a centralised Bellman-Ford computation."),
  P("The second system, **LightDrop**, is a reliable file-transfer protocol built on top of UDP. A file is split into numbered packets, each protected by a CRC-32 checksum. The receiver discards corrupted packets, tracks gaps in the sequence space and requests only the missing packets using negative acknowledgements (NACKs), a form of selective-repeat ARQ. A SHA-256 digest of the whole file confirms end-to-end integrity. With artificially injected loss of up to 50% and bit corruption of up to 10%, every transfer of a 1 MB file completed with a byte-identical copy, and every corrupted packet was detected by the checksum."),
  P("Both systems are written in Python using only the standard library, include automated tests, and are available as an open-source repository."),
  new Paragraph({ spacing: { before: 200, line: LINE }, alignment: AlignmentType.JUSTIFIED,
    children: [new TextRun({ text: "Keywords: ", bold: true, font: FONT, size: 24 }),
               new TextRun({ text: "distance-vector routing, Bellman-Ford, count-to-infinity, evacuation, UDP, CRC-32, selective repeat, NACK, reliable transfer.", italics: true, font: FONT, size: 24 })] }),
];

// TOC entries: [label, key, level]
const tocEntries = [
  ["Abstract", "Abstract", 0],
  ["1  Introduction", "CHAPTER 1", 0],
  ["1.1  Background", "1.1", 1], ["1.2  Problem Statement", "1.2", 1], ["1.3  Objectives", "1.3", 1], ["1.4  Scope of the Project", "1.4", 1],
  ["2  Literature Review and Background Theory", "CHAPTER 2", 0],
  ["2.1  Routing and Distance-Vector Protocols", "2.1", 1], ["2.2  The Bellman-Ford Algorithm", "2.2", 1],
  ["2.3  The Count-to-Infinity Problem", "2.3", 1], ["2.4  UDP and Reliable Transport", "2.4", 1],
  ["2.5  Error Detection with CRC", "2.5", 1], ["2.6  Related Work", "2.6", 1],
  ["3  System Design", "CHAPTER 3", 0],
  ["3.1  SafeExit Design", "3.1", 1], ["3.2  LightDrop Design", "3.2", 1],
  ["4  Implementation", "CHAPTER 4", 0],
  ["4.1  Tools and Environment", "4.1", 1], ["4.2  SafeExit Implementation", "4.2", 1], ["4.3  LightDrop Implementation", "4.3", 1], ["4.4  Testing", "4.4", 1],
  ["5  Results and Discussion", "CHAPTER 5", 0],
  ["5.1  SafeExit Results", "5.1", 1], ["5.2  LightDrop Results", "5.2", 1], ["5.3  Discussion", "5.3", 1],
  ["6  Conclusion and Future Scope", "CHAPTER 6", 0],
  ["References", "References", 0], ["Appendix A: How to Run", "Appendix A", 0],
];

function tocPara([label, key, level]) {
  const page = TOC[key] ?? "";
  return new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: TEXT_W, leader: "dot" }],
    indent: { left: level ? 480 : 0 },
    spacing: { line: 252, after: level ? 0 : 30, before: level ? 0 : 50 },
    children: [new TextRun({ text: label, bold: !level, font: FONT, size: 24 }),
               new TextRun({ text: `\t${page}`, bold: !level, font: FONT, size: 24 })],
  });
}

const toc = [...unnumbered("Table of Contents"), ...tocEntries.map(tocPara)];

// ---------------------------------------------------------------- Chapter 1
const ch1 = [
  ...chapter(1, "Introduction"),
  H2("1.1  Background"),
  P("Computer networks repeatedly solve two problems: *finding a good path* between nodes, handled by routing protocols such as RIP and OSPF, and *delivering data reliably* over a lossy medium, handled by transport protocols such as TCP. These ideas apply naturally beyond data networks."),
  P("Building evacuation is one such domain. Conventional exit signs are static and may point towards a fire. If signs could talk to their neighbours, they would form a network whose destinations are exits and whose links are corridors, and finding the way out becomes a shortest-path routing problem."),
  P("Reliable file delivery over UDP is the other classic problem: datagrams may be lost, reordered or corrupted, and reliability must be added by the application, as modern protocols such as QUIC do."),
  H2("1.2  Problem Statement"),
  numbered("**SafeExit:** design a decentralised system in which every exit sign is a router running Bellman-Ford with its neighbours, always indicating the shortest path to a safe exit and adapting when fire or smoke makes areas unsafe.", "nums"),
  numbered("**LightDrop:** design a UDP protocol that splits a file into packets, detects corruption with a checksum and recovers lost or corrupted packets so the received file is identical.", "nums"),
  H2("1.3  Objectives"),
  bullet("Implement distributed distance-vector routing with fire and smoke modelled as link-cost changes."),
  bullet("Demonstrate the count-to-infinity problem and evaluate remedies, verifying results against centralised Bellman-Ford."),
  bullet("Design a packet format with sequence numbers and a CRC-32 checksum."),
  bullet("Implement NACK-based selective repeat and measure it under controlled loss and corruption."),
  H2("1.4  Scope of the Project"),
  P("SafeExit is a simulation in which signs exchange messages in synchronous rounds and hazards are entered by the user; the routing logic is what a physical sign would run. LightDrop is a real UDP program for one machine or a LAN, with faults injected in software."),
];

// ---------------------------------------------------------------- Chapter 2
const ch2 = [
  ...chapter(2, "Literature Review and Background Theory"),
  H2("2.1  Routing and Distance-Vector Protocols"),
  P("Routing algorithms are commonly classified as *link-state* or *distance-vector* [1]. In a link-state protocol such as OSPF, every router floods a description of its links to all routers, so each router knows the complete topology and runs Dijkstra’s algorithm locally. In a distance-vector protocol such as RIP [2], a router knows only the cost to its directly connected neighbours. It periodically sends its neighbours a *distance vector*, a list of the best known cost to every destination. Each router combines the vectors it receives with its own link costs to update its routing table. This needs little memory and no global knowledge, which suits small devices such as exit signs."),
  H2("2.2  The Bellman-Ford Algorithm"),
  P("The Bellman-Ford algorithm [3], [4] computes shortest paths from a single source in a weighted graph. It works even with negative edge weights and runs in O(|V|·|E|) time. Its core is the *Bellman-Ford equation*: if Dₓ(y) is the least cost from node x to destination y, and c(x,v) is the cost of the link from x to neighbour v, then"),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 120, line: LINE },
    children: [new TextRun({ text: "Dₓ(y) = minᵥ { c(x, v) + Dᵥ(y) }", italics: true, font: FONT, size: 26 }),
               new TextRun({ text: "          (2.1)", font: FONT, size: 24 })] }),
  P("The centralised algorithm sets the source distance to zero and all other distances to infinity, then relaxes every edge |V| − 1 times. A further pass that still finds an improvement indicates a negative cycle. In the distributed version, each node evaluates equation (2.1) using the vectors received from its neighbours. Under static link costs, this asynchronous process is guaranteed to converge to the correct least costs [1]."),
  H2("2.3  The Count-to-Infinity Problem"),
  P("Distance-vector routing reacts quickly to good news (a cost decrease) but slowly to bad news. When a link fails, two neighbours can each believe that the other still has a route to the lost destination. They then raise their costs a little at a time, which is known as *counting to infinity*. Common remedies are [1], [2]:"),
  bullet("**Split horizon / poisoned reverse:** a router never advertises a route back to the neighbour it learned it from, or advertises it with infinite cost. This removes loops between two nodes but not longer loops."),
  bullet("**A maximum cost:** RIP treats 16 hops as infinity, which bounds how long counting can last."),
  bullet("**Path information:** path-vector protocols such as BGP [5] carry the full path with each route, so a router can reject any route that already contains itself. This removes routing loops of every length."),
  H2("2.4  UDP and Reliable Transport"),
  P("UDP [6] provides connectionless, best-effort delivery with an 8-byte header and an optional 16-bit checksum. TCP [7] adds reliability using sequence numbers, acknowledgements, retransmission timers and flow control. Automatic Repeat reQuest (ARQ) schemes fall into three families [1], [8]:"),
  bullet("**Stop-and-Wait:** send one packet and wait for its acknowledgement. This is simple but wastes capacity on links with long delays."),
  bullet("**Go-Back-N:** send a window of packets. When one is lost, it and every packet after it are sent again."),
  bullet("**Selective Repeat:** retransmit only the packets that were actually lost. This requires the receiver to buffer out-of-order packets."),
  P("Negative acknowledgements (NACKs), in which the receiver reports what is *missing* instead of acknowledging what arrived, reduce the number of control messages when losses are rare. NACKs are used by reliable multicast protocols such as NORM [9]."),
  H2("2.5  Error Detection with CRC"),
  P("A Cyclic Redundancy Check (CRC) treats a message as a polynomial over GF(2) and appends the remainder of dividing it by a generator polynomial [10]. CRC-32, the code used by Ethernet, detects all single-bit errors, all double-bit errors, every odd number of bit errors and all burst errors of up to 32 bits. It is much stronger than the 16-bit ones’-complement Internet checksum used by UDP. A cryptographic hash such as SHA-256 [11] is used on top of the CRC as an end-to-end check over the whole file."),
  H2("2.6  Related Work"),
  P("Wireless sensor networks have been used for dynamic evacuation guidance, with sensor nodes computing safe paths in a distributed way [12]. Reliable transfer over UDP is used by TFTP [13] (stop-and-wait) and QUIC [14]; LightDrop applies the same ideas in a small form suited to study."),
];

// ---------------------------------------------------------------- Chapter 3
const ch3 = [
  ...chapter(3, "System Design"),
  H2("3.1  SafeExit Design"),
  H3("3.1.1  Network Model"),
  P("A building floor is modelled as an undirected weighted graph G = (V, E). Vertices are **signs** (routers) or **exits** (destinations); edges are corridors weighted by walking length in metres. Each sign knows only its own links. In networking terms, a sign is a router, an exit is a destination network, a corridor is a link, a sign engulfed by fire is a failed router, and the arrow a sign shows is its next hop."),
  H3("3.1.2  Hazard Model"),
  P("Hazards are expressed purely as link-cost changes. **Fire** makes a node dead: it stops advertising and all its links cost infinity. **Smoke** multiplies a corridor’s cost by 5, so it is used only when no reasonable alternative exists. A **blocked** corridor costs infinity."),
  H3("3.1.3  Routing Protocol"),
  P("Each sign stores, for every known exit, the best cost, next hop and full path. In every round each live sign sends its distance vector to its neighbours and then recomputes its table with equation (2.1); an exit reports distance zero to itself. The protocol has converged when a round changes no table. Three loop-prevention measures are combined: **poisoned reverse**, a **maximum cost** of 1000 m, and a **loop guard** that rejects any route whose advertised path already contains the receiving sign. Each sign shows an arrow towards the next hop of its cheapest route, or “no safe exit” (shelter in place) if it has none."),
  ...figure("fig_floor_normal.png", "Test floor: 12 signs, 3 exits. Green arrows show each sign’s next hop in normal conditions; blue labels are distances to the nearest exit", 3.8),
  H2("3.2  LightDrop Design"),
  H3("3.2.1  Packet Format"),
  P("All LightDrop messages share one 22-byte header followed by an optional payload (Figure 2). The 1472-byte maximum datagram fits a 1500-byte Ethernet frame with IP and UDP headers, avoiding fragmentation; a random 32-bit session ID keeps transfers apart."),
  ...figure("fig_packet_format.png", "LightDrop packet format", 5.4),
  ...table("LightDrop packet types", ["Type", "Direction", "Payload / purpose"], [
    ["META (1)", "S → R", "JSON: file name, size, chunk size, SHA-256"],
    ["META_ACK (2)", "R → S", "Receiver is ready"],
    ["DATA (3)", "S → R", "One chunk of the file (seq = chunk index)"],
    ["DONE (4)", "S → R", "All packets sent; ask for status"],
    ["NACK (5)", "R → S", "List of missing sequence numbers (up to 362)"],
    ["COMPLETE (6)", "R → S", "All chunks received; SHA-256 result"],
  ], [22, 18, 60]),
  H3("3.2.2  Protocol Operation"),
  P("A transfer has four phases (Figure 3): (1) **handshake** – META is repeated until META_ACK arrives; (2) **bulk send** – every DATA packet is sent once, back to back; (3) **status query** – DONE is answered by a NACK of missing sequence numbers, or COMPLETE; (4) **repair** – only NACKed packets are resent, then back to (3). Unanswered control messages are repeated after a 0.5 s timeout, and a packet failing its CRC is dropped and treated as lost: selective-repeat ARQ driven by NACKs."),
];

// ---------------------------------------------------------------- Chapter 4
const ch4 = [
  ...chapter(4, "Implementation"),
  H2("4.1  Tools and Environment"),
  P("Both systems are implemented in **Python 3** (3.10 or newer) using only the standard library: `socket` for UDP, `struct` for binary packet encoding, `zlib` for CRC-32, `hashlib` for SHA-256, `threading` for running both endpoints at once, and `unittest` for tests, so the code runs unchanged on Linux, macOS and Windows. SafeExit is split into `building.py` (floor plan), `router.py` (sign routers and rounds), `bellman_ford.py` (reference algorithm) and a command-line simulator; LightDrop into `packet.py` (format and CRC), `channel.py` (fault injection), `sender.py` and `receiver.py`."),
  H2("4.2  SafeExit Implementation"),
  P("The heart of SafeExit is the `recompute` method of `SignRouter`, which applies the Bellman-Ford equation to the vectors heard from neighbours. Each heard entry carries a cost and the path it describes:"),
  ...code([
    "def recompute(self, loop_guard=True):",
    "    new, paths = {}, {}                       # (exit's own 0 entry omitted)",
    "    if self.alive:",
    "        for nbr, vector in self.heard.items():",
    "            link = self.links.get(nbr, INF)",
    "            if link >= INF: continue              # dead neighbour / blocked",
    "            for exit_id, (d, path) in vector.items():",
    "                if loop_guard and self.id in path:",
    "                    continue                      # would loop through me",
    "                total = link + d                  # Bellman-Ford equation",
    "                if total < MAX_COST and total < new.get(exit_id, (INF,))[0]:",
    "                    new[exit_id] = (total, nbr)",
    "                    paths[exit_id] = (self.id,) + path",
    "    changed, self.table, self.paths = new != self.table, new, paths",
    "    return changed",
  ]),
  P("`EvacuationNetwork.step()` performs one synchronous round: all live signs build their advertisements (with poisoned reverse), these are delivered, and only then does every sign recompute. `set_fire()` marks a router dead and sets its links to infinite cost. For verification, `bellman_ford()` joins all usable exits to a virtual sink at distance 0, relaxes every directed arc up to |V| − 1 times, and finally checks for negative cycles."),
  H2("4.3  LightDrop Implementation"),
  P("Packets are encoded with the `struct` format `!2sBBIIIHI`. The CRC is computed over the header with its CRC field set to zero and then continued over the payload, so any bit flip in the header or the data is caught:"),
  ...code([
    "HEADER = struct.Struct(\"!2sBBIIIHI\")      # 22 bytes, network byte order",
    "",
    "def encode(ptype, session, seq, total, payload=b\"\"):",
    "    h0  = HEADER.pack(b\"LD\", 1, ptype, session, seq, total,",
    "                      len(payload), 0)          # CRC field = 0",
    "    crc = zlib.crc32(payload, zlib.crc32(h0)) & 0xFFFFFFFF",
    "    return HEADER.pack(b\"LD\", 1, ptype, session, seq, total,",
    "                       len(payload), crc) + payload",
  ]),
  P("The receiver keeps a dictionary that maps sequence numbers to chunks. When DONE arrives, the receiver computes the missing set as all sequence numbers in the range 0 to N−1 that are not yet in the dictionary. If any are missing, it returns them in a NACK (at most 362 per packet). Otherwise it joins the chunks, checks the SHA-256 digest against the one announced in META, writes the file and replies COMPLETE. The `LossyChannel` class wraps the sender’s socket, dropping each datagram with probability *p_loss* and flipping one random bit with probability *p_corrupt*, using a seeded generator so experiments are repeatable."),
  ...figure("fig_sequence.png", "LightDrop message sequence with one lost and one corrupted packet", 3.3),
  H2("4.4  Testing"),
  P("Twelve automated tests check both systems. For SafeExit, they cover normal routing, rerouting around fire (no path may pass through a burning node), smoke avoidance, an isolated sign that reports no exit, the faster convergence given by the loop guard, and 40 random hazard scenarios that must all match centralised Bellman-Ford. For LightDrop, they cover encoding and decoding, detection of *every possible single-bit flip* in a packet, file splitting, a clean transfer, a transfer with 30% loss and 10% corruption, and an empty file. All tests pass."),
];

// ---------------------------------------------------------------- Chapter 5
const ldRows = LD.map((r) => [
  `${Math.round(r.loss * 100)}%`, `${Math.round(r.corrupt * 100)}%`, r.sent, r.resent,
  r.corrupted, r.crc_rejected, r.rounds, r.seconds.toFixed(2), r.ok ? "Yes" : "No",
]);
const modes = Object.keys(conv);
const scen = ["Fire at S6", "Fire at S10", "Fire at S10 + S8", "Fire at S1 + S10"];

const ch5 = [
  ...chapter(5, "Results and Discussion"),
  H2("5.1  SafeExit Results"),
  P("All experiments use the floor in Figure 1, which has 12 signs, 3 exits and 20 corridors. Starting from empty tables, the signs converge in **7 rounds** with 280 distance-vector messages. Each sign then points to its nearest exit, for example S1 to Exit A at 10 m, S8 to Exit B at 15 m and S10 to Exit C at 15 m."),
  P("Figure 4 shows the network after fires break out at S10 and S8. These fires cut off Exit B and Exit C, so the remaining signs re-route through Exit A. S12, which previously pointed north towards Exit B at 30 m, now points west and follows S12 → S11 → S7 → S3 → S2 → S1 → Exit A (85 m). No route passes through a burning sign, and the distances match those computed by centralised Bellman-Ford."),
  ...figure("fig_floor_fire.png", "Routes after fire at S10 and S8 (red). Dashed corridors are unusable; all signs re-route to Exit A", 4.3),
  P("Table 2 and Figure 5 compare how quickly the network re-converges with and without loop protection. When a fire removes an alternative route but other routes remain (fire at S6), all variants recover in 3–4 rounds, because good news spreads quickly. When an exit becomes unreachable, plain distance-vector routing counts to infinity: signs keep pointing at each other while their costs slowly climb to the 1000 m ceiling, which takes 66–97 rounds. During that time some signs point people around in circles. Poisoned reverse helps only partly, because the loops here involve more than two signs. The path-based loop guard removes the problem completely, and the network re-converges in **9 rounds** in every case, which is about 7–11 times faster."),
  ...table("Rounds to re-converge after a fire", ["Scenario", ...modes], scen.map((s, i) => [s, ...modes.map((m) => conv[m][i])]), [28, 24, 24, 24]),
  ...figure("fig_convergence.png", "Re-convergence time with different loop-prevention techniques", 4.6),
  H2("5.2  LightDrop Results"),
  P("A 1,000,000-byte random file (977 packets of 1024 bytes) was transferred over the loopback interface at increasing levels of injected loss and corruption, using a fixed random seed. Table 3 and Figure 6 summarise the results (Corr. = corruption rate, Flipped = packets damaged by the channel, CRC rej. = packets rejected by the receiver, Rounds = NACK rounds, Same = received file identical)."),
  ...table("LightDrop transfer of a 1 MB file under injected faults",
    ["Loss", "Corr.", "Sent", "Resent", "Flipped", "CRC rej.", "Rounds", "Time (s)", "Same"],
    ldRows, [9, 10, 11, 10, 11, 11, 11, 10, 11]),
  ...figure("fig_lightdrop.png", "DATA packets sent and retransmitted for different loss / corruption rates", 4.6),
  P("Three observations stand out. First, **every transfer produced a byte-identical file**, confirmed by SHA-256, even with half of all packets dropped. Second, the CRC rejected exactly as many packets as were corrupted, so no damaged packet was accepted. Third, because only the missing packets are resent, the total number sent stays close to the theoretical minimum of N/(1 − p) for a loss rate p (about 1954 packets for p = 0.5, against the 2151 measured, which also includes corrupted packets). Go-Back-N, by contrast, would resend whole windows after each loss. The transfer time rises sharply at high loss because DONE and NACK messages are lost too. Each lost control message costs a full 0.5 s timeout, and that cost dominates at 30–50% loss."),
  H2("5.3  Discussion"),
  P("The SafeExit experiments show that a decentralised network of simple signs can compute globally correct evacuation routes using only messages between neighbours. They also show why the choice of loop prevention matters: in an emergency, the slow convergence of plain distance-vector routing would mean signs giving wrong directions for many update periods. Carrying the path with each advertisement adds a few bytes per entry but bounds convergence time by the diameter of the network."),
  P("The NACK-based design of LightDrop needs very little control traffic when losses are rare (one DONE and one COMPLETE on a clean link) and stays efficient at high loss, but its reliance on control-message timeouts hurts latency. Repeating DONE, or adapting the timeout to the measured round-trip time as TCP does, would reduce this cost."),
];

// ---------------------------------------------------------------- Chapter 6
const ch6 = [
  ...chapter(6, "Conclusion and Future Scope"),
  H2("6.1  Conclusion"),
  P("This project applied two core ideas from computer networks to practical problems. **SafeExit** showed that exit signs acting as distance-vector routers can find the shortest safe evacuation path with the Bellman-Ford algorithm and adapt automatically to fire and smoke. Combining poisoned reverse with a path-based loop guard cut re-convergence time from as many as 97 rounds to 9. **LightDrop** showed that a small protocol on top of UDP can provide fully reliable file transfer by combining sequence numbers, CRC-32 error detection, NACK-based selective repeat and an end-to-end SHA-256 check. It delivered correct files even with 50% packet loss. Both systems are verified by automated tests and are available as open-source code."),
  H2("6.2  Future Scope"),
  bullet("**SafeExit hardware:** run the router on microcontrollers (for example ESP32) with smoke and temperature sensors, using wireless links such as BLE mesh, Zigbee or LoRa."),
  bullet("**Crowd-aware costs:** include occupancy or congestion in link costs so that people are spread across exits."),
  bullet("**Multi-floor buildings:** model stairwells and lifts as special links, and add asynchronous, event-triggered updates."),
  bullet("**LightDrop flow and congestion control:** add a sending window and an adaptive timeout based on measured round-trip time."),
  bullet("**Security:** authenticate routing messages so a malicious sign cannot advertise false routes, and encrypt LightDrop payloads (for example with DTLS)."),
  bullet("**Forward error correction:** add parity or Reed-Solomon packets so that small losses are repaired without retransmission."),
];

const refs = [
  "J. F. Kurose and K. W. Ross, *Computer Networking: A Top-Down Approach*, 8th ed. Pearson, 2021.",
  "G. Malkin, “RIP Version 2,” RFC 2453, IETF, Nov. 1998.",
  "R. Bellman, “On a routing problem,” *Quarterly of Applied Mathematics*, vol. 16, no. 1, pp. 87–90, 1958.",
  "L. R. Ford Jr. and D. R. Fulkerson, *Flows in Networks*. Princeton University Press, 1962.",
  "Y. Rekhter, T. Li and S. Hares, “A Border Gateway Protocol 4 (BGP-4),” RFC 4271, IETF, Jan. 2006.",
  "J. Postel, “User Datagram Protocol,” RFC 768, IETF, Aug. 1980.",
  "W. Eddy, Ed., “Transmission Control Protocol (TCP),” RFC 9293, IETF, Aug. 2022.",
  "A. S. Tanenbaum, N. Feamster and D. J. Wetherall, *Computer Networks*, 6th ed. Pearson, 2021.",
  "B. Adamson, C. Bormann, M. Handley and J. Macker, “NACK-Oriented Reliable Multicast (NORM) Transport Protocol,” RFC 5740, IETF, Nov. 2009.",
  "W. W. Peterson and D. T. Brown, “Cyclic codes for error detection,” *Proceedings of the IRE*, vol. 49, no. 1, pp. 228–235, 1961.",
  "National Institute of Standards and Technology, “Secure Hash Standard (SHS),” FIPS PUB 180-4, Aug. 2015.",
  "Y.-C. Tseng, M.-S. Pan and Y.-Y. Tsai, “Wireless sensor networks for emergency navigation,” *IEEE Computer*, vol. 39, no. 7, pp. 55–62, 2006.",
  "K. Sollins, “The TFTP Protocol (Revision 2),” RFC 1350, IETF, Jul. 1992.",
  "J. Iyengar and M. Thomson, Eds., “QUIC: A UDP-Based Multiplexed and Secure Transport,” RFC 9000, IETF, May 2021.",
];
const references = [
  ...unnumbered("References"),
  ...refs.map((r, i) => new Paragraph({
    alignment: AlignmentType.JUSTIFIED, spacing: { line: 252, after: 60 },
    indent: { left: 567, hanging: 567 },
    children: [new TextRun({ text: `[${i + 1}]\t`, font: FONT, size: 24 }), ...runs(r, { size: 24 })],
    tabStops: [{ type: TabStopType.LEFT, position: 567 }],
  })),
];

const appendix = [
  new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 200 },
    children: [new TextRun({ text: "APPENDIX A: HOW TO RUN", bold: true, size: 28, font: FONT })] }),
  P("Requirements: Python 3.10 or newer. No packages need to be installed. Source code: https://github.com/abhijeet-copperhead/CN-Project", { align: AlignmentType.LEFT }),
  H3("A.1  SafeExit"),
  ...code([
    "python3 -m safeexit                      # normal routing",
    "python3 -m safeexit --fire S6            # fire at sign S6",
    "python3 -m safeexit --live --fire S10,S8 # fire breaks out",
  ]),
  H3("A.2  LightDrop"),
  ...code([
    "python3 -m lightdrop demo --size 500000 --loss 0.2 --corrupt 0.05",
    "# two terminals (or two machines on a LAN):",
    "python3 -m lightdrop receive --port 9000 --out downloads",
    "python3 -m lightdrop send a.pdf --host 127.0.0.1 --port 9000 --loss 0.1",
    "python3 -m unittest discover -s tests    # run all tests",
  ]),
];

const lofHead = (t) => new Paragraph({ spacing: { before: 280, after: 100 }, keepNext: true,
  children: [new TextRun({ text: t, bold: true, size: 26, font: FONT })] });
const lofLine = (t) => new Paragraph({ spacing: { line: 264, after: 30 }, indent: { left: 480 },
  children: [new TextRun({ text: t.replace(/ \(.*$/, ""), font: FONT, size: 22 })] });
const lof = () => [
  lofHead("List of Figures"), ...figures.map((f) => lofLine(f.split(". ")[0])),
  lofHead("List of Tables"), ...tables.map(lofLine),
];

// ---------------------------------------------------------------- assemble
const footer = (fmt) => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
  children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 22 })] })] });

const body = [...ch1, ...ch2, ...ch3, ...ch4, ...ch5, ...ch6, ...references, ...appendix];
// figures[] / tables[] are filled while body is built, so build LOF afterwards
const front = [...abstract, ...toc, ...lof()];

const pageProps = (start, fmt) => ({
  page: { size: PAGE, margin: MARGIN, pageNumbers: { start, formatType: fmt } },
});

const doc = new Document({
  creator: "[Student Name]", title: "SafeExit and LightDrop - Computer Networks Project Report",
  styles: {
    default: { document: { run: { font: FONT, size: 24 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 32, bold: true }, paragraph: { outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 28, bold: true }, paragraph: { outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 24, bold: true }, paragraph: { outlineLevel: 2 } },
    ],
  },
  numbering: { config: [
    { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 567, hanging: 283 } } } }] },
    { reference: "nums", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 567, hanging: 340 } } } }] },
  ] },
  sections: [
    { properties: { page: { size: PAGE, margin: MARGIN } }, children: titlePage },
    { properties: pageProps(1, NumberFormat.LOWER_ROMAN), footers: { default: footer() },
      children: front },
    { properties: pageProps(1, NumberFormat.DECIMAL), footers: { default: footer() },
      children: body },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  const out = path.join(DIR, "CN_Project_Report.docx");
  fs.writeFileSync(out, buf);
  console.log("wrote", out, `(${figures.length} figures, ${tables.length} tables)`);
});
