import { describe, expect, it } from "vitest";
import { buildCsvDocument, escapeCsvCell } from "@/modules/export/service";

describe("CRM CSV Export Safety", () => {
  it("neutralizes spreadsheet formula injection prefixes", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+989110001234")).toBe("'+989110001234");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell("  =1+1")).toBe("'  =1+1");
    expect(escapeCsvCell("|calc")).toBe("'|calc");
  });

  it("quotes cells containing commas, quotes, or newlines per RFC-4180", () => {
    expect(escapeCsvCell('علی، "نمونه"')).toBe('"علی، ""نمونه"""');
    expect(escapeCsvCell("خط اول\nخط دوم")).toBe('"خط اول\nخط دوم"');
  });

  it("prepends UTF-8 BOM for Persian Excel compatibility", () => {
    const csv = buildCsvDocument(["نام", "یادداشت"], [["احمدی", "=1+1"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("نام,یادداشت\r\nاحمدی,'=1+1\r\n");
  });
});
