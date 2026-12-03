"""Excel (.xlsx) and Bespoke Patterned PDF Statement generation services."""
import math
from datetime import date
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from typing import Optional

from fpdf import FPDF
from fpdf.drawing import DeviceRGB
from fpdf.enums import RenderStyle
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from app.schemas import (
    AccountRead,
    BudgetUtilizationRead,
    ReportAnalyticsSummary,
    TransactionRead,
)

CURRENCY_SYMBOLS: dict[str, str] = {
    "USD": "$",
    "EUR": "EUR ",
    "GBP": "GBP ",
}

# Latin-1 safe currency symbols supported natively by PDF core Helvetica (`$`, `€` is CP1252 not ISO-8859-1, `£` IS ISO-8859-1 \xa3!)
PDF_CURRENCY_PREFIX: dict[str, str] = {
    "USD": "$",
    "GBP": "\xa3",
    "EUR": "EUR ",
}


def generate_excel_report(
    analytics: ReportAnalyticsSummary,
    transactions: list[TransactionRead],
) -> bytes:
    wb = Workbook()
    ws_sum = wb.active
    ws_sum.title = "Summary"

    header_fill = PatternFill(start_color="0352FF", end_color="0352FF", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    ws_sum["A1"] = f"FinanceTrace — {analytics.period_label}"
    ws_sum["A1"].font = Font(size=14, bold=True)
    ws_sum["A2"] = f"Period: {analytics.start_date.isoformat()} to {analytics.end_date.isoformat()}"
    ws_sum["A3"] = "Generated using FinanceTrace"

    ws_sum.append([])
    ws_sum.append(["Metric", "Value"])
    for cell in ws_sum[5]:
        cell.fill = header_fill
        cell.font = header_font

    ws_sum.append(["Total Income", float(analytics.total_income)])
    ws_sum.append(["Total Expenses", float(analytics.total_expense)])
    ws_sum.append(["Net Savings", float(analytics.net_savings)])
    ws_sum.append(["Transactions", analytics.transaction_count])

    ws_sum.append([])
    ws_sum.append(["Category", "Amount Spent", "Share (%)"])
    cat_hdr_row = ws_sum.max_row
    for cell in ws_sum[cat_hdr_row]:
        cell.fill = header_fill
        cell.font = header_font
    for item in analytics.breakdown:
        ws_sum.append([item.label, float(item.value), item.pct])

    for col in ("A", "B", "C"):
        ws_sum.column_dimensions[col].width = 24

    ws_tx = wb.create_sheet(title="Transactions")
    headers = ["Date", "Account", "Category", "Type", "Description", "Amount"]
    ws_tx.append(headers)
    for cell in ws_tx[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left")

    for t in transactions:
        ws_tx.append(
            [
                t.transaction_date.isoformat(),
                t.account_name,
                t.category_name,
                t.type,
                t.description or "",
                float(t.signed_amount),
            ]
        )

    for col, width in zip(("A", "B", "C", "D", "E", "F"), (14, 24, 18, 12, 38, 16)):
        ws_tx.column_dimensions[col].width = width

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _pdf_safe(text: str) -> str:
    return (
        (text or "")
        .replace("—", "-")
        .replace("–", "-")
        .replace("−", "-")
        .replace("•", "*")
        .replace("→", "to")
        .replace("€", "EUR ")
        .replace("Ż", "Z")
        .replace("ż", "z")
        .replace("ł", "l")
        .replace("Ł", "L")
        .replace("ą", "a")
        .replace("ę", "e")
        .replace("ś", "s")
        .replace("ć", "c")
        .replace("ń", "n")
        .replace("ó", "o")
        .replace("ź", "z")
        .encode("latin-1", errors="replace")
        .decode("latin-1")
    )


def _fmt_pdf_money(amount: Decimal | float | int, currency: str = "USD", signed: bool = False) -> str:
    val = Decimal(str(amount))
    prefix = PDF_CURRENCY_PREFIX.get(currency.upper(), f"{currency.upper()} ")
    abs_str = f"{abs(val):,.2f}"
    if signed:
        sign = "+" if val >= 0 else "-"
        return _pdf_safe(f"{sign}{prefix}{abs_str}")
    if val < 0:
        return _pdf_safe(f"-{prefix}{abs_str}")
    return _pdf_safe(f"{prefix}{abs_str}")


class FinanceTraceStatementPDF(FPDF):
    """
    Editorial form-style Financial Statement PDF inspired by structured institutional
    documents — using FinanceTrace's crisp geometric vector patterns (ZERO gradients),
    segmented D-D-M-M-Y-Y-Y-Y date boxes, dashed-baseline fields, vector FT emblem,
    'Generated using FinanceTrace' attribution, and solid layered blue Bezier waves.
    """

    def __init__(self, pattern_id: str = "topography", generated_on: Optional[date] = None):
        super().__init__(orientation="P", unit="mm", format="A4")
        self.pattern_id = (
            pattern_id if pattern_id and pattern_id != "none" else "topography"
        )
        self.generated_on = generated_on or date.today()
        self.alias_nb_pages()

    def draw_ft_logo(self, x: float, y: float, size: float = 12.0) -> None:
        """Draw the exact vector FinanceTrace 'FT' emblem from /logo.svg."""
        self.set_dash_pattern()
        self.set_fill_color(3, 82, 255)  # #0352FF Royal Blue
        self.rect(
            x,
            y,
            size,
            size,
            style=RenderStyle.F,
            round_corners=True,
            corner_radius=size * 0.22,
        )

        # Proportional white geometric bars matching /logo.svg (906x908 viewBox)
        self.set_fill_color(255, 255, 255)
        r_bar = size * 0.045
        # 1. Top horizontal bar
        self.rect(
            x + size * 0.245,
            y + size * 0.158,
            size * 0.510,
            size * 0.156,
            style=RenderStyle.F,
            round_corners=True,
            corner_radius=r_bar,
        )
        # 2. Left vertical stem
        self.rect(
            x + size * 0.245,
            y + size * 0.333,
            size * 0.156,
            size * 0.509,
            style=RenderStyle.F,
            round_corners=True,
            corner_radius=r_bar,
        )
        # 3. Middle crossbar
        self.rect(
            x + size * 0.366,
            y + size * 0.462,
            size * 0.389,
            size * 0.156,
            style=RenderStyle.F,
            round_corners=True,
            corner_radius=r_bar,
        )
        # 4. Bottom-right T-stem accent
        self.rect(
            x + size * 0.500,
            y + size * 0.637,
            size * 0.156,
            size * 0.205,
            style=RenderStyle.F,
            round_corners=True,
            corner_radius=r_bar,
        )

    def draw_patterned_section_bar(
        self,
        x: float,
        y: float,
        w: float,
        h: float,
        title: str,
    ) -> None:
        """
        Render a crisp dark-navy / obsidian rounded banner overlaid with FinanceTrace's
        architectural vector pattern (zero gradients) and a centered solid title plaque.
        """
        self.set_dash_pattern()
        # Solid deep vault navy base (#082347) with #0B0F17 border
        self.set_fill_color(8, 35, 71)
        self.set_draw_color(11, 15, 23)
        self.set_line_width(0.3)
        self.rect(
            x,
            y,
            w,
            h,
            style=RenderStyle.DF,
            round_corners=True,
            corner_radius=1.5,
        )

        # Clip vector pattern strictly inside the ribbon bar
        with self.rect_clip(x + 0.4, y + 0.4, w - 0.8, h - 0.8):
            self._render_vector_pattern(x, y, w, h)

        # Solid center plaque so uppercase white heading is 100% legible over any pattern
        self.set_font("Helvetica", "B", 8.8)
        title_clean = _pdf_safe(title.upper())
        tw = self.get_string_width(title_clean)
        plaque_w = min(w - 6.0, tw + 11.0)
        plaque_x = x + (w - plaque_w) / 2.0
        self.set_fill_color(8, 35, 71)
        self.rect(
            plaque_x,
            y + 0.55,
            plaque_w,
            h - 1.1,
            style=RenderStyle.F,
            round_corners=True,
            corner_radius=1.0,
        )

        self.set_text_color(255, 255, 255)
        self.set_xy(x, y + (h - 4.2) / 2.0)
        self.cell(w, 4.2, title_clean, align="C")

    def _render_vector_pattern(self, x: float, y: float, w: float, h: float) -> None:
        pid = self.pattern_id
        if pid == "dot-matrix":
            self.set_fill_color(59, 130, 246)
            step_x = 4.2
            step_y = 2.6
            col = 0
            cx = x + 2.0
            while cx < x + w:
                cy = y + (1.3 if col % 2 == 0 else 2.5)
                while cy < y + h:
                    self.circle(cx, cy, radius=0.42, style=RenderStyle.F)
                    cy += step_y
                cx += step_x
                col += 1
            return

        if pid == "blueprint":
            self.set_draw_color(29, 78, 216)
            self.set_line_width(0.22)
            gx = x + 4.5
            while gx < x + w:
                self.line(gx, y, gx, y + h)
                gx += 5.5
            gy = y + 2.4
            while gy < y + h:
                self.line(x, gy, x + w, gy)
                gy += 2.6
            self.set_fill_color(96, 165, 250)
            gx = x + 4.5
            while gx < x + w:
                self.circle(gx, y + 2.4, radius=0.38, style=RenderStyle.F)
                gx += 11.0
            return

        if pid == "vault-diagonal":
            self.set_draw_color(37, 99, 235)
            self.set_line_width(0.26)
            dx = -h
            idx = 0
            while dx < w + h:
                if idx % 2 == 0:
                    self.set_draw_color(37, 99, 235)
                else:
                    self.set_draw_color(30, 58, 138)
                self.line(x + dx, y + h, x + dx + h * 1.15, y)
                dx += 3.6
                idx += 1
            return

        if pid == "isometric":
            self.set_draw_color(37, 99, 235)
            self.set_line_width(0.24)
            tile_w = 8.0
            tx = x - tile_w
            while tx < x + w + tile_w:
                mid_x = tx + tile_w / 2.0
                mid_y = y + h / 2.0
                self.line(tx, mid_y, mid_x, y)
                self.line(mid_x, y, tx + tile_w, mid_y)
                self.line(tx + tile_w, mid_y, mid_x, y + h)
                self.line(mid_x, y + h, tx, mid_y)
                self.line(mid_x, y, mid_x, y + h)
                tx += tile_w
            return

        if pid == "guilloche":
            for phase, rgb in ((0.0, (59, 130, 246)), (math.pi, (30, 64, 175))):
                self.set_draw_color(*rgb)
                self.set_line_width(0.26)
                prev_px = x
                prev_py = y + h / 2.0 + math.sin(phase) * (h * 0.34)
                step = 2.4
                px = x + step
                while px <= x + w + step:
                    angle = ((px - x) / 16.0) * math.tau + phase
                    py = y + h / 2.0 + math.sin(angle) * (h * 0.34)
                    self.line(prev_px, prev_py, px, py)
                    prev_px, prev_py = px, py
                    px += step
            return

        # Default: `topography` — smooth architectural elevation waves
        for row_offset, amp, rgb in (
            (-1.9, 1.15, (30, 64, 175)),
            (0.0, 1.35, (59, 130, 246)),
            (1.9, 1.05, (37, 99, 235)),
        ):
            self.set_draw_color(*rgb)
            self.set_line_width(0.26)
            prev_px = x
            base_y = y + h / 2.0 + row_offset
            prev_py = base_y + math.sin(row_offset) * amp
            step = 3.0
            px = x + step
            while px <= x + w + step:
                t = (px - x) / 22.0
                py = base_y + math.sin(t * math.tau + row_offset) * amp * 0.85 + math.cos(t * 3.1) * 0.45
                self.line(prev_px, prev_py, px, py)
                prev_px, prev_py = px, py
                px += step

    def draw_dashed_field(
        self,
        x: float,
        y: float,
        w: float,
        label: str,
        value: str,
        value_color: tuple[int, int, int] = (11, 15, 23),
        solid_blue_underline: bool = False,
        right_align_value: bool = False,
    ) -> None:
        """Render `Label:  Value` sitting on a crisp dashed baseline (or solid blue accent line)."""
        self.set_font("Helvetica", "", 8.8)
        self.set_text_color(38, 45, 58)
        lbl = _pdf_safe(label)
        lbl_w = self.get_string_width(lbl) + 2.2
        self.set_xy(x, y)
        self.cell(lbl_w, 4.8, lbl)

        self.set_font("Helvetica", "B", 9.0)
        self.set_text_color(*value_color)
        val_clean = _pdf_safe(value)
        max_val_w = max(12.0, w - lbl_w - 1.0)
        while len(val_clean) > 4 and self.get_string_width(val_clean) > max_val_w:
            val_clean = val_clean[:-2] + "."

        self.set_xy(x + lbl_w, y)
        self.cell(w - lbl_w, 4.8, val_clean, align="R" if right_align_value else "L")

        line_y = y + 5.7
        if solid_blue_underline:
            self.set_dash_pattern()
            self.set_draw_color(3, 82, 255)
            self.set_line_width(0.55)
            self.line(x, line_y, x + w, line_y)
        else:
            self.set_dash_pattern(dash=1.1, gap=0.95)
            self.set_draw_color(160, 170, 184)
            self.set_line_width(0.26)
            self.line(x, line_y, x + w, line_y)
            self.set_dash_pattern()

    def draw_checkbox_item(
        self,
        x: float,
        y: float,
        checked: bool,
        label: str,
    ) -> None:
        """Render a crisp square checkbox (`[✓]` in Royal Blue `#0352FF` when checked)."""
        box_s = 3.8
        self.set_dash_pattern()
        if checked:
            self.set_fill_color(3, 82, 255)
            self.set_draw_color(3, 82, 255)
            self.set_line_width(0.32)
            self.rect(
                x,
                y + 0.5,
                box_s,
                box_s,
                style=RenderStyle.DF,
                round_corners=True,
                corner_radius=0.6,
            )
            # Crisp white vector checkmark
            self.set_draw_color(255, 255, 255)
            self.set_line_width(0.55)
            self.line(x + 0.85, y + 2.45, x + 1.65, y + 3.25)
            self.line(x + 1.65, y + 3.25, x + 3.05, y + 1.35)
        else:
            self.set_fill_color(255, 255, 255)
            self.set_draw_color(148, 163, 184)
            self.set_line_width(0.32)
            self.rect(
                x,
                y + 0.5,
                box_s,
                box_s,
                style=RenderStyle.DF,
                round_corners=True,
                corner_radius=0.6,
            )

        self.set_font("Helvetica", "", 8.6)
        self.set_text_color(20, 26, 36)
        self.set_xy(x + box_s + 2.6, y + 0.2)
        self.cell(78.0, 4.6, _pdf_safe(label))

    def footer(self) -> None:
        """
        Full-bleed solid layered blue Bezier wave footer at the bottom of every page
        (ZERO gradients — solid Steel Blue #3B82F6 + Vault Navy #00297A + contour stroke).
        """
        self.set_dash_pattern()

        # Upper Wave — Solid Steel Blue (#3B82F6)
        with self.new_path() as p1:
            p1.style.fill_color = DeviceRGB(59 / 255, 130 / 255, 246 / 255)
            p1.style.stroke_color = None
            p1.move_to(0, 283.5)
            p1.curve_to(48, 276.0, 102, 293.5, 152, 285.0)
            p1.curve_to(178, 280.5, 196, 270.0, 210, 259.0)
            p1.line_to(210, 297.0)
            p1.line_to(0, 297.0)
            p1.close()

        # Subtle architectural contour line echoing FinanceTrace's pattern language
        with self.new_path() as pc:
            pc.style.fill_color = None
            pc.style.stroke_color = DeviceRGB(147 / 255, 197 / 255, 253 / 255)
            pc.style.stroke_width = 0.35
            pc.move_to(0, 286.2)
            pc.curve_to(50, 279.0, 104, 295.0, 154, 287.2)
            pc.curve_to(180, 282.8, 197, 273.5, 210, 263.5)

        # Lower Overlapping Wave — Solid Deep Vault Navy (#00297A)
        with self.new_path() as p2:
            p2.style.fill_color = DeviceRGB(0 / 255, 41 / 255, 122 / 255)
            p2.style.stroke_color = None
            p2.move_to(0, 294.0)
            p2.curve_to(44, 284.5, 92, 285.0, 138, 293.0)
            p2.curve_to(168, 296.5, 190, 285.0, 210, 274.5)
            p2.line_to(210, 297.0)
            p2.line_to(0, 297.0)
            p2.close()

        # Subtle page indicator tucked cleanly in bottom-right wave corner
        self.set_font("Helvetica", "B", 7.2)
        self.set_text_color(255, 255, 255)
        self.set_xy(162, 290.2)
        self.cell(34, 4.0, f"Page {self.page_no()} / {{nb}}", align="R")


def _draw_top_brand_and_date_header(
    pdf: FinanceTraceStatementPDF,
    headline: str,
    subtitle: str,
    period_box_text: str,
    gen_date: date,
) -> None:
    # Left Bold Statement Title
    pdf.set_font("Helvetica", "B", 23)
    pdf.set_text_color(8, 35, 71)
    pdf.set_xy(16, 15.5)
    pdf.cell(128, 10, _pdf_safe(headline))

    pdf.set_font("Helvetica", "", 9.2)
    pdf.set_text_color(92, 102, 119)
    pdf.set_xy(16, 25.2)
    pdf.cell(128, 5, _pdf_safe(subtitle))

    # Right Stacked FT Vector Emblem + FINANCETRACE Wordmark
    pdf.draw_ft_logo(168.0, 12.2, size=11.5)
    pdf.set_font("Helvetica", "B", 10.2)
    pdf.set_text_color(11, 15, 23)
    pdf.set_xy(152.0, 25.0)
    pdf.cell(43.5, 4.5, "FINANCETRACE", align="C")

    pdf.set_font("Helvetica", "", 6.8)
    pdf.set_text_color(71, 85, 105)
    pdf.set_xy(152.0, 29.0)
    pdf.cell(43.5, 3.8, "PERSONAL FINANCE", align="C")

    # Metadata Row: Dashed Statement Period Box (Left) + 8 Dashed [D][D][M][M][Y][Y][Y][Y] Boxes (Right)
    pdf.set_font("Helvetica", "", 8.6)
    pdf.set_text_color(38, 45, 58)
    pdf.set_xy(16.0, 35.2)
    pdf.cell(96.0, 4.5, "Statement Period:")

    pdf.set_dash_pattern(dash=1.1, gap=0.9)
    pdf.set_draw_color(148, 163, 184)
    pdf.set_line_width(0.28)
    pdf.rect(16.0, 40.2, 96.0, 7.6, style=RenderStyle.D)
    pdf.set_dash_pattern()

    pdf.set_font("Helvetica", "B", 8.8)
    pdf.set_text_color(11, 15, 23)
    pdf.set_xy(18.5, 41.6)
    pdf.cell(91.0, 4.8, _pdf_safe(period_box_text))

    # Right 8-box Date (`D D M M Y Y Y Y`)
    pdf.set_font("Helvetica", "", 8.6)
    pdf.set_text_color(38, 45, 58)
    pdf.set_xy(119.5, 35.2)
    pdf.cell(74.5, 4.5, "Date:")

    digits = gen_date.strftime("%d%m%Y")
    captions = ["D", "D", "M", "M", "Y", "Y", "Y", "Y"]
    box_w = 7.75
    box_h = 7.6
    gap = 1.75
    for idx, (dig, cap) in enumerate(zip(digits, captions)):
        bx = 119.5 + idx * (box_w + gap)
        pdf.set_dash_pattern(dash=1.0, gap=0.85)
        pdf.set_draw_color(148, 163, 184)
        pdf.set_line_width(0.28)
        pdf.rect(bx, 40.2, box_w, box_h, style=RenderStyle.D)
        pdf.set_dash_pattern()

        pdf.set_font("Helvetica", "B", 9.2)
        pdf.set_text_color(11, 15, 23)
        pdf.set_xy(bx, 41.6)
        pdf.cell(box_w, 4.8, dig, align="C")

        pdf.set_font("Helvetica", "", 6.8)
        pdf.set_text_color(92, 102, 119)
        pdf.set_xy(bx, 48.4)
        pdf.cell(box_w, 3.5, cap, align="C")


def generate_pdf_report_file(
    output_path: Path,
    title: str,
    analytics: ReportAnalyticsSummary,
    transactions: list[TransactionRead],
    *,
    user_full_name: str = "Account Holder",
    user_email: str = "",
    user_handle: str = "",
    currency: str = "USD",
    header_pattern: str = "topography",
    accounts: Optional[list[AccountRead]] = None,
    budgets: Optional[list[BudgetUtilizationRead]] = None,
    generated_on: Optional[date] = None,
) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    gen_date = generated_on or date.today()
    cur_code = (currency or "USD").upper()[:3]
    acct_list = accounts or []
    budget_list = budgets or []

    pdf = FinanceTraceStatementPDF(pattern_id=header_pattern, generated_on=gen_date)
    # Keep bottom margin clear of the full-bleed wave footer (259mm..297mm)
    pdf.set_auto_page_break(auto=True, margin=40)
    pdf.add_page()

    period_str = (
        f"{analytics.start_date.isoformat()}  to  {analytics.end_date.isoformat()}   |   {cur_code}"
    )
    _draw_top_brand_and_date_header(
        pdf,
        headline="Financial Statement",
        subtitle=title,
        period_box_text=period_str,
        gen_date=gen_date,
    )

    left_x = 16.0
    right_x = 109.0
    col_w = 85.0
    full_w = 178.0

    # ------------------------------------------------------------------
    # SECTION 1: ACCOUNT HOLDER INFORMATION
    # ------------------------------------------------------------------
    pdf.draw_patterned_section_bar(left_x, 55.0, full_w, 7.2, "Account Holder Information")

    holder_name = user_full_name.strip() or user_email.split("@")[0] or "Account Holder"
    handle_disp = f"@{user_handle.lstrip('@')}" if user_handle else holder_name.lower().replace(" ", "")
    pdf.draw_dashed_field(left_x, 65.8, col_w, "Full Name:", holder_name)
    pdf.draw_dashed_field(right_x, 65.8, col_w, "Username:", handle_disp)
    pdf.draw_dashed_field(left_x, 74.8, col_w, "Email Address:", user_email or "Not specified")
    pdf.draw_dashed_field(right_x, 74.8, col_w, "Reporting Currency:", cur_code)

    # ------------------------------------------------------------------
    # SECTION 2: EXECUTIVE FINANCIAL SUMMARY
    # ------------------------------------------------------------------
    pdf.draw_patterned_section_bar(left_x, 86.2, full_w, 7.2, "Executive Financial Summary")

    inc_dec = Decimal(str(analytics.total_income))
    exp_dec = Decimal(str(analytics.total_expense))
    net_dec = Decimal(str(analytics.net_savings))
    savings_pct = (
        max(0, round(float(net_dec / inc_dec * 100))) if inc_dec > 0 else 0
    )

    pdf.draw_dashed_field(
        left_x,
        97.0,
        col_w,
        "Total Income:",
        _fmt_pdf_money(inc_dec, cur_code, signed=True),
        value_color=(3, 82, 255),
        right_align_value=True,
    )
    pdf.draw_dashed_field(
        right_x,
        97.0,
        col_w,
        "Total Expenses:",
        _fmt_pdf_money(-exp_dec if exp_dec > 0 else Decimal("0.00"), cur_code),
        right_align_value=True,
    )
    pdf.draw_dashed_field(
        left_x,
        106.0,
        col_w,
        "Net Cash Flow:",
        _fmt_pdf_money(net_dec, cur_code, signed=True),
        value_color=(3, 82, 255) if net_dec >= 0 else (11, 15, 23),
        right_align_value=True,
    )
    pdf.draw_dashed_field(
        right_x,
        106.0,
        col_w,
        "Savings Rate & Volume:",
        f"{savings_pct}%  ({analytics.transaction_count} transactions)",
        right_align_value=True,
    )

    # ------------------------------------------------------------------
    # SECTION 3: ACCOUNT BALANCES & INSTITUTIONS
    # ------------------------------------------------------------------
    pdf.draw_patterned_section_bar(left_x, 117.4, full_w, 7.2, "Account Balances & Institutions")

    if acct_list:
        shown_accts = acct_list[:6]
        for idx, acct in enumerate(shown_accts):
            col_x = left_x if idx % 2 == 0 else right_x
            row_y = 128.2 + (idx // 2) * 8.8
            acct_lbl = acct.name[:24]
            if acct.mask:
                acct_lbl = f"{acct.name[:19]} (..{acct.mask}):"
            else:
                acct_lbl = f"{acct_lbl}:"
            bal_dec = Decimal(str(acct.current_balance))
            pdf.draw_dashed_field(
                col_x,
                row_y,
                col_w,
                acct_lbl,
                _fmt_pdf_money(bal_dec, acct.currency or cur_code),
                right_align_value=True,
            )
        acct_rows_used = (len(shown_accts) + 1) // 2
    else:
        total_tx_net = _fmt_pdf_money(net_dec, cur_code, signed=True)
        pdf.draw_dashed_field(
            left_x,
            128.2,
            col_w,
            "Active Accounts:",
            "Summary Ledger",
            right_align_value=True,
        )
        pdf.draw_dashed_field(
            right_x,
            128.2,
            col_w,
            "Period Net Movement:",
            total_tx_net,
            right_align_value=True,
        )
        acct_rows_used = 1

    split_y = max(158.0, 128.2 + acct_rows_used * 8.8 + 5.0)

    # ------------------------------------------------------------------
    # SECTION 4: SIDE-BY-SIDE SPLIT PATTERNED BARS
    #            Left: CATEGORY SPENDING   |   Right: STATEMENT HIGHLIGHTS
    # ------------------------------------------------------------------
    pdf.draw_patterned_section_bar(left_x, split_y, col_w, 7.2, "Category Spending")
    pdf.draw_patterned_section_bar(right_x, split_y, col_w, 7.2, "Statement Highlights")

    top_cats = analytics.breakdown[:3]
    for idx in range(3):
        cy = split_y + 10.6 + idx * 8.6
        if idx < len(top_cats):
            c_item = top_cats[idx]
            pdf.draw_dashed_field(
                left_x,
                cy,
                col_w,
                f"{c_item.label[:20]}:",
                f"{_fmt_pdf_money(c_item.value, cur_code)} ({c_item.pct:.0f}%)",
                right_align_value=True,
            )
        else:
            pdf.draw_dashed_field(left_x, cy, col_w, f"Category {idx + 1}:", "-", right_align_value=True)

    # Highlighted solid Royal Blue underline on row 4 (matching reference bottom-left accent bar)
    pdf.draw_dashed_field(
        left_x,
        split_y + 10.6 + 3 * 8.6,
        col_w,
        "Total Period Spending:",
        _fmt_pdf_money(exp_dec, cur_code),
        value_color=(3, 82, 255),
        solid_blue_underline=True,
        right_align_value=True,
    )

    # Right Checklist Items (`[✓]` Royal Blue vector checkboxes)
    over_budget_cnt = sum(1 for b in budget_list if b.over_budget)
    reconciled_ok = all(t.is_reconciled for t in transactions) if transactions else True
    within_budgets = over_budget_cnt == 0

    checklist = [
        (net_dec >= 0, "Positive Net Cash Flow in Period"),
        (savings_pct >= 20, "20%+ Savings Rate Target Achieved"),
        (reconciled_ok, "Recorded Transactions Reconciled"),
        (
            within_budgets,
            "All Active Budgets Within Limit"
            if within_budgets
            else f"{over_budget_cnt} Budget Category Exceeded Limit",
        ),
    ]
    for idx, (is_checked, chk_label) in enumerate(checklist):
        pdf.draw_checkbox_item(right_x, split_y + 10.8 + idx * 8.2, is_checked, chk_label)

    # ------------------------------------------------------------------
    # CONFIRMATION & "GENERATED USING FINANCETRACE" ATTRIBUTION BLOCK
    # ------------------------------------------------------------------
    sign_y = max(218.0, split_y + 49.5)
    pdf.set_font("Helvetica", "", 8.6)
    pdf.set_text_color(38, 45, 58)
    pdf.set_xy(left_x, sign_y)
    pdf.cell(
        full_w,
        4.6,
        "This statement summarizes recorded balances, income, and expenses for the selected reporting period.",
    )

    pdf.draw_dashed_field(
        left_x,
        sign_y + 8.0,
        col_w,
        "Prepared For:",
        holder_name,
    )
    pdf.draw_dashed_field(
        right_x,
        sign_y + 8.0,
        col_w,
        "Generated using:",
        f"FinanceTrace  |  {gen_date.strftime('%d / %m / %Y')}",
        value_color=(3, 82, 255),
    )

    # ------------------------------------------------------------------
    # PAGE 2+: ITEMIZED TRANSACTION LEDGER (when transactions exist)
    # ------------------------------------------------------------------
    if transactions:
        pdf.add_page()
        _draw_top_brand_and_date_header(
            pdf,
            headline="Transaction Ledger",
            subtitle=f"{len(transactions)} recorded transactions · {analytics.period_label}",
            period_box_text=period_str,
            gen_date=gen_date,
        )

        pdf.draw_patterned_section_bar(left_x, 55.0, full_w, 7.2, "Itemized Period Transactions")
        pdf.set_y(65.0)

        def draw_ledger_table_head(top_y: float) -> float:
            pdf.set_fill_color(244, 243, 239)
            pdf.set_draw_color(197, 194, 184)
            pdf.set_line_width(0.28)
            pdf.rect(left_x, top_y, full_w, 6.8, style=RenderStyle.DF)
            pdf.set_font("Helvetica", "B", 8.2)
            pdf.set_text_color(11, 15, 23)
            pdf.set_xy(left_x + 2.0, top_y + 1.2)
            pdf.cell(24.0, 4.4, "DATE")
            pdf.cell(34.0, 4.4, "ACCOUNT")
            pdf.cell(30.0, 4.4, "CATEGORY")
            pdf.cell(56.0, 4.4, "MERCHANT / DESCRIPTION")
            pdf.cell(30.0, 4.4, "AMOUNT", align="R")
            return top_y + 7.6

        cur_y = draw_ledger_table_head(65.0)

        for tx in transactions[:80]:
            if cur_y > 238.0:
                # Footer attribution line before page break
                pdf.set_font("Helvetica", "I", 8.0)
                pdf.set_text_color(92, 102, 119)
                pdf.set_xy(left_x, 246.0)
                pdf.cell(full_w, 4.2, "Generated using FinanceTrace", align="R")

                pdf.add_page()
                pdf.draw_ft_logo(182.5, 12.0, size=9.5)
                pdf.set_font("Helvetica", "B", 14)
                pdf.set_text_color(8, 35, 71)
                pdf.set_xy(left_x, 14.0)
                pdf.cell(150.0, 7.0, _pdf_safe(f"Transaction Ledger (Continued) - {title}"))
                pdf.draw_patterned_section_bar(
                    left_x, 24.5, full_w, 6.8, "Itemized Period Transactions"
                )
                cur_y = draw_ledger_table_head(34.0)

            pdf.set_font("Helvetica", "", 8.4)
            pdf.set_text_color(38, 45, 58)
            pdf.set_xy(left_x + 2.0, cur_y)
            pdf.cell(24.0, 5.4, tx.transaction_date.isoformat())
            pdf.cell(34.0, 5.4, _pdf_safe((tx.account_name or "")[:19]))
            pdf.cell(30.0, 5.4, _pdf_safe((tx.category_name or "")[:17]))

            pdf.set_font("Helvetica", "B", 8.4)
            pdf.set_text_color(11, 15, 23)
            pdf.cell(56.0, 5.4, _pdf_safe((tx.description or "")[:33]))

            amt_dec = Decimal(str(tx.signed_amount))
            if amt_dec >= 0:
                pdf.set_text_color(3, 82, 255)
            else:
                pdf.set_text_color(11, 15, 23)
            pdf.cell(30.0, 5.4, _fmt_pdf_money(amt_dec, cur_code, signed=True), align="R")

            line_y = cur_y + 5.8
            pdf.set_dash_pattern(dash=0.9, gap=0.9)
            pdf.set_draw_color(203, 213, 225)
            pdf.set_line_width(0.22)
            pdf.line(left_x, line_y, left_x + full_w, line_y)
            pdf.set_dash_pattern()
            cur_y += 6.5

        pdf.set_font("Helvetica", "B", 8.2)
        pdf.set_text_color(3, 82, 255)
        pdf.set_xy(left_x, min(246.0, cur_y + 3.5))
        pdf.cell(
            full_w,
            4.5,
            f"Generated using FinanceTrace  |  {gen_date.strftime('%d / %m / %Y')}",
            align="R",
        )

    pdf.output(str(output_path))
    return output_path
