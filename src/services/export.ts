// ─── Visus Scribe — Export Service ────────────────────────────────────────
// Exports a complete book to .docx (via the `docx` npm package) and
// .epub (manual construction with ZIP).
//
// Future: integrate Pandoc for broader format support.

import { prisma } from "@/lib/prisma";
import {
  Document,
  Packer,
  Paragraph,
  HeadingLevel,
  AlignmentType,
  PageBreak,
} from "docx";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ExportOptions {
  format: "docx" | "epub";
  includeTableOfContents: boolean;
  title: string;
  author?: string;
}

// ─── DOCX Export ─────────────────────────────────────────────────────────────

/**
 * Generate a .docx buffer for a complete book.
 * Each chapter becomes a Heading 1, each scene beat becomes a Heading 2 or paragraph.
 */
export async function generateDocx(bookId: string): Promise<Buffer> {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      chapters: {
        orderBy: { chapterNumber: "asc" },
        include: {
          sceneBeats: {
            orderBy: { beatNumber: "asc" },
          },
        },
      },
    },
  });

  if (!book) {
    throw new Error(`Book ${bookId} not found`);
  }

  const children: Paragraph[] = [];

  // ─── Title Page ──────────────────────────────────────────────────────────
  children.push(
    new Paragraph({
      text: book.title,
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
    new Paragraph({
      text: book.subtitle || "",
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
    new Paragraph({
      text: `Genre: ${book.genre}  |  Mode: ${book.mode}`,
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
    }),
    new Paragraph({
      text: "Generated with Visus Scribe",
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
    })
  );

  // ─── Chapters ────────────────────────────────────────────────────────────
  for (const chapter of book.chapters) {
    if (chapter.status !== "COMPLETE" && chapter.status !== "DRAFTING") {
      continue; // Skip outline-only chapters
    }

    // Chapter title
    children.push(
      new Paragraph({
        children: [new PageBreak()],
      }),
      new Paragraph({
        text: `Chapter ${chapter.chapterNumber}: ${chapter.title}`,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 400, after: 200 },
      })
    );

    // Scene beats
    for (const beat of chapter.sceneBeats) {
      if (beat.content.trim()) {
        children.push(
          new Paragraph({
            text: beat.heading,
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 200, after: 100 },
          }),
          ...splitContentIntoParagraphs(beat.content)
        );
      }
    }
  }

  const doc = new Document({
    creator: "Visus Scribe",
    title: book.title,
    description: `A ${book.genre} book in ${book.mode} mode.`,
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return Buffer.from(buffer);
}

/**
 * Split long prose text into separate paragraphs for the DOCX.
 */
function splitContentIntoParagraphs(content: string): Paragraph[] {
  const lines = content.split(/\n\s*\n/); // split on blank lines
  return lines
    .filter((line) => line.trim())
    .map(
      (line) =>
        new Paragraph({
          text: line.trim(),
          spacing: { after: 120 },
        })
    );
}

// ─── EPUB Export ─────────────────────────────────────────────────────────────

/**
 * Generate an .epub buffer for a complete book.
 * EPUB is a ZIP file containing XHTML, a manifest, and metadata.
 * This is a simplified implementation — for production, consider using a
 * dedicated library like `epub-gen` or Pandoc for richer features.
 */
export async function generateEpub(bookId: string): Promise<Buffer> {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      chapters: {
        orderBy: { chapterNumber: "asc" },
        include: {
          sceneBeats: {
            orderBy: { beatNumber: "asc" },
          },
        },
      },
    },
  });

  if (!book) {
    throw new Error(`Book ${bookId} not found`);
  }

  // Dynamically import JSZip to avoid bundle issues
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();

  // ─── mimetype (must be first, uncompressed) ──────────────────────────────
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });

  // ─── META-INF/container.xml ──────────────────────────────────────────────
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;
  zip.folder("META-INF")?.file("container.xml", containerXml);

  // ─── Build chapter XHTML files ──────────────────────────────────────────
  const xhtmlFiles: string[] = [];
  const manifestItems: string[] = [];
  const spineItems: string[] = [];

  for (const chapter of book.chapters) {
    if (chapter.status !== "COMPLETE" && chapter.status !== "DRAFTING") continue;

    const fileName = `chapter-${chapter.chapterNumber}.xhtml`;
    const id = `chapter-${chapter.chapterNumber}`;

    let bodyContent = `<h1>Chapter ${chapter.chapterNumber}: ${chapter.title}</h1>\n`;

    for (const beat of chapter.sceneBeats) {
      if (beat.content.trim()) {
        bodyContent += `<h2>${escapeXml(beat.heading)}</h2>\n`;
        bodyContent += beat.content
          .split(/\n\s*\n/)
          .filter((p) => p.trim())
          .map((p) => `<p>${escapeXml(p.trim())}</p>`)
          .join("\n");
        bodyContent += "\n";
      }
    }

    const xhtml = buildXhtml(book.title, bodyContent);
    zip.folder("OEBPS")?.file(fileName, xhtml);

    xhtmlFiles.push(fileName);
    manifestItems.push(
      `    <item id="${id}" href="${fileName}" media-type="application/xhtml+xml"/>`
    );
    spineItems.push(`    <itemref idref="${id}"/>`);
  }

  // ─── Build content.opf ──────────────────────────────────────────────────
  const contentOpf = buildContentOpf(book, xhtmlFiles);
  zip.folder("OEBPS")?.file("content.opf", contentOpf);

  // ─── Build toc.ncx (for e-reader navigation) ────────────────────────────
  const tocNcx = buildTocNcx(book);
  zip.folder("OEBPS")?.file("toc.ncx", tocNcx);

  // ─── Generate ZIP buffer ────────────────────────────────────────────────
  const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
  return Buffer.from(zipBuffer);
}

// ─── EPUB Helpers ────────────────────────────────────────────────────────────

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&" + "amp;")
    .replace(/</g, "&" + "lt;")
    .replace(/>/g, "&" + "gt;")
    .replace(/"/g, "&" + "quot;")
    .replace(/'/g, "&#39;");
}

function buildXhtml(title: string, bodyContent: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${bodyContent}
</body>
</html>`;
}

function buildContentOpf(
  book: { id: string; title: string },
  xhtmlFiles: string[]
): string {
  const items = xhtmlFiles
    .map(
      (file, i) =>
        `    <item id="chapter-${i + 1}" href="${file}" media-type="application/xhtml+xml"/>`
    )
    .join("\n");

  const spineItems = xhtmlFiles
    .map((_, i) => `    <itemref idref="chapter-${i + 1}"/>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="book-id" version="2.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${escapeXml(book.title)}</dc:title>
    <dc:creator>Generated by Visus Scribe</dc:creator>
    <dc:language>en</dc:language>
    <dc:identifier id="book-id">urn:uuid:${book.id}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
${items}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>`;
}

function buildTocNcx(book: { title: string; chapters: unknown[] }): string {
  // Minimal TOC - can be expanded for richer navigation
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE ncx PUBLIC "-//NISO//DTD ncx 2005-1//EN" "http://www.daisy.org/z3986/2005/ncx-2005-1.dtd">
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="book-${Date.now()}"/>
    <meta name="dtb:depth" content="2"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle>
    <text>${escapeXml(book.title)}</text>
  </docTitle>
  <navMap>
    <navPoint id="toc" playOrder="1">
      <navLabel><text>Table of Contents</text></navLabel>
      <content src="chapter-1.xhtml"/>
    </navPoint>
  </navMap>
</ncx>`;
}

// ─── Unified Export Function ─────────────────────────────────────────────────

/**
 * Export a book to the specified format. Returns { buffer, filename, mimeType }.
 */
export async function exportBook(
  bookId: string,
  format: "docx" | "epub"
): Promise<{ buffer: Buffer; filename: string; mimeType: string }> {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
  });

  if (!book) {
    throw new Error(`Book ${bookId} not found`);
  }

  const sanitizedTitle = book.title
    .replace(/[^a-zA-Z0-9\s-]/g, "")
    .replace(/\s+/g, "_")
    .toLowerCase();

  if (format === "docx") {
    const buffer = await generateDocx(bookId);
    return {
      buffer,
      filename: `${sanitizedTitle}.docx`,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }

  // EPUB
  const buffer = await generateEpub(bookId);
  return {
    buffer,
    filename: `${sanitizedTitle}.epub`,
    mimeType: "application/epub+zip",
  };
}