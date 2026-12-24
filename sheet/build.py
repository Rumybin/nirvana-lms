"""Builds the ready-made sheet that follows the LMS. Upload the result to Google Drive as a Google Sheet.

One tab answers one question. The hidden tabs hold the numbers the LMS sends, the visible tabs only
read them. Places the script writes to or listens to have a name (see NAMES at the end).

    python build.py sample.json nirvana-sheet.xlsx
"""

import json
import sys
from pathlib import Path

import xlsxwriter
from xlsxwriter.utility import xl_col_to_name, xl_rowcol_to_cell

ART = Path(__file__).parent / "art"

# The reds of the LMS. A sheet cannot follow the brand color of a workspace, so this is Nirvana's.
DEEP, MAROON, CRIMSON, PETAL = "#350005", "#760015", "#A90525", "#EE6668"
PINK, PINK_LINE = "#FDECEF", "#F2B8C2"
CANVAS, CARD, TRACK = "#F5F3F6", "#FFFFFF", "#F3E9EC"
INK, SOFT, SILVER, GOOD, GOOD_SOFT = "#2A1015", "#6A585F", "#D3D1D6", "#17694A", "#E2F0E9"
HEAT = [("#FCEBED", INK), ("#F6C6CD", INK), ("#E88A98", INK), ("#C2304C", "#FFFFFF"), ("#760015", "#FFFFFF")]

FUNCTIONS, SKILLS, STEPS, PEOPLE, WAITING, DECISIONS = 10, 24, 8, 200, 60, 40


def google(formula):
    """A formula the way Google writes it into an Excel file. It turns back into itself on upload."""
    return '=IFERROR(__xludf.DUMMYFUNCTION("%s"),"")' % formula.replace('"', '""')


def info(name):
    return f'IFERROR(VLOOKUP("{name}",_info!$A:$C,2,0),"")'


class Book:
    def __init__(self, path):
        self.file = xlsxwriter.Workbook(path)
        self.styles = {}

    def style(self, **look):
        look = {"font_name": "Poppins", "font_size": 10, "font_color": INK, "valign": "vcenter", "bg_color": CANVAS, **look}
        name = json.dumps(look, sort_keys=True)
        if name not in self.styles:
            self.styles[name] = self.file.add_format(look)
        return self.styles[name]


class Page:
    """A visible tab: a banner with a picture, one question, and below it one thing to look at."""

    def __init__(self, book, name, question, picture, columns, rows):
        self.book, self.columns, self.rows = book, columns, rows
        self.tab = book.file.add_worksheet(name)
        self.tab.hide_gridlines(2)
        self.tab.set_tab_color(CRIMSON)
        self.tab.set_landscape()
        for i, width in enumerate(columns):
            self.tab.set_column_pixels(i, i, width)
        for row in range(rows):
            for column in range(len(columns)):
                self.tab.write_blank(row, column, None, book.style())
        for row, (height, color) in enumerate([(72, MAROON), (26, CRIMSON), (14, CANVAS)]):
            self.height(row + 1, height)
            for column in range(len(columns)):
                self.tab.write_blank(row, column, None, book.style(bg_color=color))
        self.tab.freeze_panes(2, 0)
        self.picture("clover-white", 1, 1, 40, 4, 16)
        self.wide = len(columns) - 1
        title = f'REPT(" ",8)&UPPER({info("site")})&" | {name.upper()}"'
        self.put(1, 1, title, until=self.wide - 1, bg_color=MAROON, font_color="#FFFFFF", font_size=20, bold=True)
        if question:
            self.put(2, 1, question, until=self.wide - 2, bg_color=CRIMSON, font_color="#FFFFFF", italic=True)
        self.scene(picture)

    def height(self, row, pixels):
        self.tab.set_row_pixels(row - 1, pixels)

    def left(self, column):
        return sum(self.columns[:column])

    def picture(self, name, row, column, height, right=0, down=0):
        from PIL import Image

        path = ART / f"{name}.png"
        scale = height / Image.open(path).height
        self.tab.insert_image(row - 1, column, str(path), {"x_scale": scale, "y_scale": scale, "x_offset": right, "y_offset": down, "object_position": 1})

    def scene(self, name):
        """The drawing stands at the right end of the banner, with its feet on the red line."""
        width, column = 96, len(self.columns) - 1
        start = sum(self.columns) - self.columns[-1] - width - 6
        while self.left(column) > start:
            column -= 1
        self.picture(name, 1, column, 72, start - self.left(column), 0)

    def put(self, row, column, value, until=None, down=None, **look):
        """Writes text, a number or a formula (without its equals sign), over several cells if asked."""
        style = self.book.style(**look)
        last_row, last_column = down or row, column if until is None else until
        if (last_row, last_column) != (row, column):
            self.tab.merge_range(row - 1, column, last_row - 1, last_column, "", style)
        if isinstance(value, str) and any(sign in value for sign in ("(", "&", "=")) and not value.startswith("'"):
            self.tab.write_formula(row - 1, column, google(value), style)
        elif isinstance(value, str):
            self.tab.write_string(row - 1, column, value.removeprefix("'"), style)
        elif value is None:
            self.tab.write_blank(row - 1, column, None, style)
        else:
            self.tab.write(row - 1, column, value, style)

    def fill(self, first, column, last, until, color, **look):
        for row in range(first - 1, last):
            for c in range(column, until + 1):
                self.tab.write_blank(row, c, None, self.book.style(bg_color=color, **look))

    def rule(self, area, formula, **look):
        """Colors cells while the formula is true. The first rule that fits wins."""
        look.setdefault("stop", True)
        self.tab.conditional_format(area, {"type": "formula", "criteria": "=" + formula, "stop_if_true": look.pop("stop"), "format": self.book.file.add_format(look)})

    def heads(self, row, names, **look):
        self.height(row, 30)
        for column, name in names.items():
            self.put(row, column, name, **{"bg_color": MAROON, "font_color": "#FFFFFF", "bold": True, "align": "center", "text_wrap": True, **look})

    def table(self, first, last, columns, height, looks, key="$B"):
        """Rows that only show when they carry something."""
        for row in range(first, last + 1):
            self.height(row, height)
            for column in columns:
                self.put(row, column, None, **{"bottom": 1, "bottom_color": CANVAS, **looks.get(column, {})})
        area = f"{xl_col_to_name(min(columns))}{first}:{xl_col_to_name(max(columns))}{last}"
        self.tab.conditional_format(area, {"type": "formula", "criteria": f'={key}{first}=""', "stop_if_true": True, "format": self.book.file.add_format({"bg_color": CANVAS, "font_color": CANVAS})})
        return area


def home(book):
    page = Page(book, "Home", "", "scene-field", [18, 14] + [60] * 8 + [14, 18, 14, 62, 66, 214, 14, 18], 25)
    put, height = page.put, page.height
    strip = {"bg_color": CRIMSON, "font_color": "#FFFFFF", "italic": True}
    page.fill(2, 0, 2, 17, CRIMSON)
    state = f'IF({info("label")}="","Live from the LMS","Live. "&{info("label")})'
    put(2, 1, f'IF(updated_at="","Not connected yet. Start on the Setup tab.",{state})', until=6, **strip)
    put(2, 7, None, until=10, num_format='"Updated "d mmm, hh:mm', align="left", **strip)
    link = {**strip, "italic": False, "bold": True, "underline": 1, "align": "right"}
    put(2, 15, f'IF({info("link")}="","",HYPERLINK({info("link")},"Open the site"))', **link)

    label = {"font_color": CRIMSON, "bold": True, "font_size": 11}
    for row, pixels in {4: 26, 5: 10, 6: 32, 7: 30, 8: 22, 9: 24, 10: 12, 24: 12, 25: 14}.items():
        height(row, pixels)
    for row in range(11, 24):
        height(row, 25)

    # What to do this week.
    put(4, 1, "This week's decision", until=9, **label)
    page.fill(5, 1, 16, 10, CARD)
    card = {"bg_color": CARD, "text_wrap": True}
    put(6, 2, info("decision title"), until=9, down=7, font_size=16, bold=True, **card)
    put(8, 2, info("decision why"), until=9, down=9, font_color=SOFT, **card)
    action = {"bg_color": DEEP, "font_color": "#FFFFFF", "font_size": 12, "bold": True, "text_wrap": True, "align": "center"}
    put(11, 2, info("decision action"), until=9, down=13, **action)
    small = {"bg_color": CARD, "font_color": SOFT, "font_size": 9, "valign": "bottom"}
    put(14, 2, "Owner", until=5, **small)
    put(14, 6, "Until", until=7, **small)
    put(14, 8, "Assign", until=9, align="center", **small)
    box = {"bg_color": PINK, "border": 1, "border_color": PINK_LINE, "bold": True}
    height(15, 32)
    put(15, 2, book.facts["decision owner"], until=5, **box)
    put(15, 6, book.facts["decision until"], until=7, num_format="d mmm yyyy", align="left", **box)
    put(15, 8, False, until=9, align="center", **{**box, "font_color": CRIMSON, "font_size": 14})
    put(16, 2, None, until=9, bg_color=CARD, font_color=CRIMSON, italic=True, font_size=9)

    # How far everyone is, leaf by leaf.
    put(18, 1, "Everyone, all skills", until=9, **label)
    page.fill(19, 1, 24, 10, CARD)
    for i, step in enumerate(["understand", "remember", "apply", "proven"]):
        column = 2 + i * 2
        row = f'MATCH("leaf {i + 1}",_info!$A:$A,0)'
        page.picture(f"step-{step}", 19, column, 24, 48, 5)
        center = {"bg_color": CARD, "align": "center"}
        put(20, column, f"IFERROR(INDEX(_info!$C:$C,{row}),0)", until=column + 1, down=21, font_size=24, bold=True, num_format="0%", **center)
        put(22, column, f'IFERROR(INDEX(_info!$B:$B,{row}),"")', until=column + 1, font_color=SOFT, valign="top", **center)
        bar = f'SPARKLINE(IFERROR(INDEX(_info!$C:$C,{row}),0),{{"charttype","bar";"max",1;"color1","{CRIMSON}"}})'
        put(23, column, bar, until=column + 1, bg_color=TRACK, border=5, border_color=CARD)

    # The next date that needs these skills.
    put(4, 12, "Next up", until=15, **label)
    page.fill(5, 12, 10, 16, CARD)
    starts = info("event starts")
    big = {"font_size": 40, "bold": True, "font_color": CRIMSON, "bg_color": CARD, "align": "center", "num_format": "0"}
    put(6, 13, f'IF({starts}="","",MAX(0,{starts}-TODAY()))', until=14, down=8, **big)
    put(9, 13, f'IF({starts}="","",IF({starts}-TODAY()=1,"day","days"))', until=14, font_color=SOFT, bg_color=CARD, align="center", valign="top")
    put(6, 15, info("event"), font_size=12, bold=True, bg_color=CARD, valign="bottom", text_wrap=True)
    put(7, 15, f'IF({starts}="","",{info("event for")}&", "&TEXT({starts},"d mmm"))', font_color=SOFT, bg_color=CARD, valign="top")
    know = info("event 2")
    put(8, 15, f'IF({starts}="","",TEXT({know},"0%")&" still know it")', bg_color=CARD, font_size=9, bold=True)
    bar = f'SPARKLINE({know},{{"charttype","bar";"max",1;"color1","{CRIMSON}"}})'
    put(9, 15, f'IF({starts}="","",{bar})', bg_color=TRACK, border=5, border_color=CARD)

    # What happens right now.
    put(11, 12, "Live", until=15, **label)
    page.fill(12, 12, 24, 16, CARD)
    for i in range(12):
        row, line = 12 + i, {"bg_color": CARD, "valign": "vcenter"}
        when = f"INDEX(_live!$A:$A,{i + 2})"
        put(row, 13, f'IF({when}="","",IF({when}>=TODAY(),TEXT({when},"hh:mm"),TEXT({when},"d mmm")))', font_color=SOFT, font_size=9, **line)
        put(row, 14, f'INDEX(_live!$B:$B,{i + 2})&""', bold=True, font_color=CRIMSON, font_size=9, **line)
        put(row, 15, f'INDEX(_live!$C:$C,{i + 2})&""', **line)


def skills(book):
    page = Page(book, "Skills", "Where do people stop?", "scene-cards", [18, 316] + [82] * FUNCTIONS + [18], 7 + SKILLS)
    put = page.put
    page.height(4, 32)
    page.height(5, 12)
    put(4, 1, "Show", align="right", font_color=SOFT)
    put(4, 2, "What holds it back", until=4, bg_color=PINK, border=1, border_color=PINK_LINE, bold=True, font_size=11, align="center")
    page.tab.data_validation(3, 2, 3, 2, {"validate": "list", "source": "=_lists!$C$2:$C$6"})
    for i, (color, ink) in enumerate(HEAT):
        put(4, 6 + i, f"'{i * 20}%", bg_color=color, font_color=ink, font_size=8, align="left", valign="bottom")
    page.rule("G4:K4", '$C$4="What holds it back"', bg_color=CANVAS, font_color=CANVAS)
    page.heads(6, {1: "Skill"}, align="left")
    page.height(6, 34)
    for column in range(2, 2 + FUNCTIONS):
        put(6, column, f'IFERROR(INDEX(_lists!$A:$A,{column}),"")&""', align="center", bold=True)
    first, last = 7, 6 + SKILLS
    for row in range(first, last + 1):
        page.height(row, 42)
        put(row, 1, f'IFERROR(INDEX(_lists!$B:$B,{row - 5}),"")&""', bold=True, bg_color=CANVAS, bottom=1, bottom_color=CANVAS)
        for column in range(2, 2 + FUNCTIONS):
            fn, skill = f"{xl_col_to_name(column)}$6", f"$B{row}"
            both = f"_skills!$A$2:$A$500,{fn},_skills!$B$2:$B$500,{skill}"
            words = f"INDEX(FILTER(_skills!$J$2:$J$500,_skills!$A$2:$A$500={fn},_skills!$B$2:$B$500={skill}),1)"
            share = f"SUMIFS(INDEX(_skills!$F$2:$I$500,0,MATCH($C$4,_skills!$F$1:$I$1,0)),{both})/SUMIFS(_skills!$D$2:$D$500,{both})"
            put(row, column, f'IF(OR({fn}="",{skill}=""),"",IFERROR(IF($C$4=_lists!$C$2,{words},{share}),""))', num_format="0%", align="center", text_wrap=True, font_size=9, border=2, border_color=CANVAS)
    heads = f"C6:{xl_col_to_name(1 + FUNCTIONS)}6"
    page.rule(heads, 'C$6<>""', bg_color=MAROON, font_color="#FFFFFF")
    page.rule(f"B{first}:B{last}", f'$B{first}<>""', bg_color=CARD)
    area = f"C{first}:{xl_col_to_name(1 + FUNCTIONS)}{last}"
    for i in reversed(range(5)):
        color, ink = HEAT[i]
        page.rule(area, f"AND(ISNUMBER(C{first}),C{first}>={i * 0.2 if i else 0})", bg_color=color, font_color=ink)
    quiet = '{"Growing","Ready","Not needed"}'
    page.rule(area, f"AND(C{first}<>\"\",ISNUMBER(MATCH(C{first},{quiet},0)))", bg_color=CARD, font_color=SOFT)
    page.rule(area, f'C{first}<>""', bg_color="#F6C6CD", font_color=DEEP)


def inbox(book, items):
    page = Page(book, "Inbox", "Who waits for an answer?", "scene-proof", [18, 66, 160, 200, 330, 74, 240, 80, 64, 0, 18], 7 + WAITING)
    put = page.put
    page.height(4, 40)
    page.height(5, 10)
    many = f'N({info("proof")})+N({info("notes")})'
    put(4, 1, f'IF({many}=0,"Nobody is waiting",({many})&" waiting")', until=2, font_size=16, bold=True, font_color=CRIMSON)
    put(4, 3, "Tick Confirm, or write a reply and tick Send.", until=4, font_color=SOFT)
    put(4, 6, None, until=8, font_color=CRIMSON, italic=True, align="right")
    page.heads(6, {1: "Kind", 2: "From", 3: "About", 4: "What they wrote", 5: "Since", 6: "Your reply", 7: "Confirm", 8: "Send"})
    put(6, 9, None)
    first, last = 7, 6 + WAITING
    text = {"bg_color": CARD, "text_wrap": True, "bottom": 1, "bottom_color": CANVAS}
    page.table(first, last, range(1, 10), 46, {
        1: {**text, "bold": True, "align": "center", "font_size": 9},
        2: {**text, "bold": True},
        3: text,
        4: {**text, "font_color": SOFT},
        5: {**text, "num_format": "d mmm", "align": "center"},
        6: {**text, "bg_color": PINK},
        7: {**text, "bg_color": PINK, "align": "center", "font_size": 13, "font_color": CRIMSON},
        8: {**text, "bg_color": PINK, "align": "center", "font_size": 13, "font_color": CRIMSON},
        9: {"font_color": CANVAS, "font_size": 6},
    })  # fmt: skip
    for i in range(WAITING):
        facts = items[i][1:] + ["", False, False, items[i][0]] if i < len(items) else [""] * 6 + [False, False, ""]
        for column, value in enumerate(facts, 1):
            if value != "":
                page.tab.write(first - 1 + i, column, value, page.tab.table[first - 1 + i][column].format)
    page.rule(f"H{first}:H{last}", f'$B{first}="Note"', bg_color=CARD, font_color=CARD)
    page.rule(f"B{first}:B{last}", f'$B{first}="Proof"', font_color=CRIMSON)
    page.rule(f"F{first}:F{last}", f"AND(ISNUMBER($F{first}),TODAY()-$F{first}>3)", font_color=CRIMSON, bold=True)
    page.tab.set_column_pixels(9, 9, 40, None, {"hidden": True})  # the id of every item


def people(book):
    page = Page(book, "People", "How far is everyone?", "scene-team", [18, 190, 96, 100, 100, 100, 100, 90, 100, 90, 18], 7 + PEOPLE)
    put = page.put
    page.height(4, 32)
    page.height(5, 12)
    put(4, 1, "Show", align="right", font_color=SOFT)
    put(4, 2, "Everyone", until=3, bg_color=PINK, border=1, border_color=PINK_LINE, bold=True, font_size=11, align="center")
    page.tab.data_validation(3, 2, 3, 2, {"validate": "list", "source": "=_lists!$E$2:$E$20"})
    first, last = 7, 6 + PEOPLE
    put(4, 4, f'COUNTIF($B${first}:$B${last},"?*")&" people"', until=5, font_color=SOFT)
    page.heads(6, {1: "Name", 2: "Function", 7: "Lessons", 8: "Last here", 9: "Waiting"})
    for column in range(3, 7):
        put(6, column, f"INDEX(_people!$G$1:$J$1,{column - 2})", bg_color=MAROON, font_color="#FFFFFF", bold=True, align="center")
    cell = {"bg_color": CARD, "align": "center", "border": 1, "border_color": CANVAS}
    name = {**cell, "bold": True, "align": "left"}
    page.table(first, last, range(1, 10), 28, {**dict.fromkeys(range(2, 10), cell), 1: name, 8: {**cell, "num_format": "d mmm"}})
    chosen = '_people!$A$2:$A$400<>"",(_people!$B$2:$B$400=$C$4)+($C$4="Everyone")'
    put(first, 1, f'IFERROR(FILTER(_people!$A$2:$B$400,{chosen}),"")', **name)
    more = "{_people!$G$2:$J$400,_people!$E$2:$E$400,_people!$D$2:$D$400,_people!$K$2:$K$400}"
    put(first, 3, f'IFERROR(FILTER({more},{chosen}),"")', **cell)
    for i in reversed(range(5)):
        color, ink = HEAT[i]
        page.rule(f"D{first}:G{last}", f"AND(ISNUMBER(D{first}),D{first}>={i * 0.2 if i else 0}*MAX(1,INDIRECT(\"_people!$F$2:$F$400\")))", bg_color=color, font_color=ink)
    page.rule(f"J{first}:J{last}", f"$J{first}>0", font_color=CRIMSON, bold=True)
    page.rule(f"J{first}:J{last}", f"$J{first}=0", font_color=CARD)


def decisions(book):
    page = Page(book, "Decisions", "Did it work?", "scene-rest", [18, 90, 220, 300, 130, 76, 100, 74, 74, 150, 76, 18], 7 + DECISIONS)
    put = page.put
    page.height(4, 40)
    page.height(5, 10)
    closed = '_decisions!$J$2:$J$200="Closed"'
    moved = f"SUMPRODUCT(({closed})*(_decisions!$I$2:$I$200>_decisions!$H$2:$H$200))"
    put(4, 1, f'IF(COUNTIF(_decisions!$J$2:$J$200,"Closed")=0,"No decision is closed yet",{moved}&" of "&COUNTIF(_decisions!$J$2:$J$200,"Closed")&" closed decisions moved people")', until=6, font_size=16, bold=True, font_color=CRIMSON)
    page.heads(6, {1: "For", 2: "Skill", 3: "What we do", 4: "Owner", 5: "Until", 6: "Leaf", 7: "Before", 8: "Now", 9: "Change", 10: "State"})
    first, last = 7, 6 + DECISIONS
    cell = {"bg_color": CARD, "align": "center", "text_wrap": True, "bottom": 1, "bottom_color": CANVAS}
    left = {**cell, "align": "left"}
    looks = {1: {**cell, "bold": True}, 2: {**left, "bold": True}, 3: left, 4: cell, 5: {**cell, "num_format": "d mmm"}, 6: cell,
             7: {**cell, "num_format": "0%", "font_color": SOFT}, 8: {**cell, "num_format": "0%", "bold": True}, 9: cell, 10: {**cell, "font_size": 9, "bold": True}}  # fmt: skip
    page.table(first, last, range(1, 11), 46, looks)
    for row in range(first, last + 1):
        for column, source in {1: "B", 2: "C", 3: "D", 4: "E", 5: "F", 6: "G", 7: "H", 8: "I", 10: "J"}.items():
            put(row, column, f'IFERROR(INDEX(_decisions!${source}:${source},{row - 5}),"")', **looks[column])
        bar = f'SPARKLINE({{MIN($H{row},$I{row}),MAX(0,$I{row}-$H{row})}},{{"charttype","bar";"max",1;"color1","{SILVER}";"color2","{GOOD}"}})'
        put(row, 9, f'IF($B{row}="","",{bar})', **looks[9])
    page.rule(f"I{first}:I{last}", f"AND(ISNUMBER($I{first}),$I{first}>$H{first})", font_color=GOOD)
    page.rule(f"K{first}:K{last}", f'$K{first}="Open"', bg_color=PINK, font_color=CRIMSON)
    page.rule(f"K{first}:K{last}", f'$K{first}="Closed"', font_color=SOFT)


def results(book, numbers):
    page = Page(book, "Results", "Does the field move?", "scene-flow", [18, 104] + [60] * (STEPS * 2) + [18], 8 + FUNCTIONS + 15)
    put = page.put
    page.height(4, 32)
    page.height(5, 12)
    month = info("month")
    put(4, 1, f'IF({month}="","",TEXT({month},"mmmm yyyy"))', until=4, font_size=16, bold=True, font_color=CRIMSON)
    put(4, 5, "Type plan and done here. The LMS gets every number.", until=10, font_color=SOFT)
    put(4, 11, None, until=17, font_color=CRIMSON, italic=True, align="right")
    page.height(6, 30)
    page.height(7, 24)
    put(6, 1, None)
    put(7, 1, None)
    for i in range(STEPS):
        column = 2 + i * 2
        name = xl_col_to_name(column)
        put(6, column, f'IFERROR(INDEX(_lists!$D:$D,{i + 2}),"")&""', until=column + 1, align="center", bold=True, border=1, border_color=CANVAS)
        put(7, column, f'IF({name}$6="","","Plan")', align="center", font_size=9)
        put(7, column + 1, f'IF({name}$6="","","Done")', align="center", font_size=9)
        page.rule(f"{name}6:{name}7", f'{name}$6<>""', bg_color=MAROON, font_color="#FFFFFF")
        after = xl_col_to_name(column + 1)
        page.rule(f"{after}7", f'{name}$6<>""', bg_color=MAROON, font_color="#FFFFFF")
    first, last = 8, 7 + FUNCTIONS
    steps = numbers["steps"]
    for i in range(FUNCTIONS):
        row = first + i
        page.height(row, 32)
        put(row, 1, f'IFERROR(INDEX(_lists!$A:$A,{i + 2}),"")&""', bold=True, align="center", border=1, border_color=CANVAS)
        for j in range(STEPS):
            facts = numbers["rows"][1 + i * steps + j] if j < steps and 1 + i * steps + j < len(numbers["rows"]) else None
            for k in range(2):
                value = facts[2 + k] if facts and (facts[2] or facts[3]) else None
                put(row, 2 + j * 2 + k, value, align="center", border=1, border_color=CANVAS, num_format="#,##0", bold=k == 1, font_color=INK if k else SOFT)
    page.rule(f"B{first}:B{last}", f'$B{first}<>""', bg_color=CARD)
    for i in range(STEPS):
        plan, done = xl_col_to_name(2 + i * 2), xl_col_to_name(3 + i * 2)
        live = f'$B{first}<>"",{plan}$6<>""'
        page.rule(f"{done}{first}:{done}{last}", f"AND({live},N({plan}{first})>0,{done}{first}>={plan}{first})", bg_color=GOOD_SOFT, font_color=GOOD)
        page.rule(f"{done}{first}:{done}{last}", f"AND({live},N({plan}{first})>0,N({done}{first})<{plan}{first}*0.5)", bg_color="#F6C6CD", font_color=DEEP)
        page.rule(f"{plan}{first}:{plan}{last}", f"AND({live})", bg_color=PINK)
        page.rule(f"{done}{first}:{done}{last}", f"AND({live})", bg_color=CARD)
    page.tab.data_validation(first - 1, 2, last - 1, 1 + STEPS * 2, {"validate": "integer", "criteria": ">=", "value": 0, "error_message": "A whole number, zero or more."})
    sums = book.file.add_worksheet("_sums")
    for column, title in enumerate(["Step", "Plan", "Done"]):
        sums.write_string(0, column, title)
    for i in range(STEPS):
        sums.write_formula(i + 1, 0, google(f'IFERROR(INDEX(_lists!$D:$D,{i + 2}),"")&""'))
        for column, source in ((1, "C"), (2, "D")):
            sums.write_formula(i + 1, column, google(f'IF($A{i + 2}="","",SUMIF(_results!$B:$B,$A{i + 2},_results!${source}:${source}))'))
    sums.hide()
    chart = book.file.add_chart({"type": "column"})
    font = {"name": "Poppins", "size": 9, "color": INK}
    for column, color in ((1, PINK_LINE), (2, CRIMSON)):
        chart.add_series({"name": ["_sums", 0, column], "categories": ["_sums", 1, 0, STEPS, 0], "values": ["_sums", 1, column, STEPS, column], "fill": {"color": color}, "gap": 60, "overlap": 0})
    chart.set_legend({"position": "top", "font": font})
    chart.set_x_axis({"num_font": font, "line": {"color": SILVER}})
    chart.set_y_axis({"num_font": font, "line": {"none": True}, "major_gridlines": {"visible": True, "line": {"color": "#ECE8EE"}}})
    chart.set_chartarea({"border": {"none": True}, "fill": {"color": CARD}})
    chart.set_size({"width": 104 + 60 * 14, "height": 300})
    page.tab.insert_chart(last + 1, 1, chart)


def setup(book):
    page = Page(book, "Setup", "Connect once. After that the numbers arrive by themselves.", "scene-sheet", [18, 56, 470, 24, 60, 260, 18], 16)
    put = page.put
    page.height(4, 40)
    put(4, 1, 'IF(updated_at="","Not connected yet","Connected")', until=2, font_size=16, bold=True, font_color=CRIMSON)
    put(4, 4, None, until=5, font_color=CRIMSON, italic=True)
    page.height(5, 10)
    steps = [
        ("Copy the script", "On the site: Sheet, then Copy the script."),
        ("Paste it here", "Extensions, Apps Script. Replace what is there. Save."),
        ("Deploy it", "Deploy, New deployment, Web app. Execute as: Me. Access: Anyone."),
        ("Paste the link", "Copy the web app link and paste it on the site. Done."),
    ]
    for i, (title, how) in enumerate(steps):
        row = 6 + i * 2
        page.height(row, 28)
        page.height(row + 1, 26)
        put(row, 1, i + 1, down=row + 1, bg_color=CRIMSON, font_color="#FFFFFF", bold=True, font_size=18, align="center", bottom=5, bottom_color=CANVAS)
        put(row, 2, title, bg_color=CARD, bold=True, font_size=12, valign="bottom")
        put(row + 1, 2, how, bg_color=CARD, font_color=SOFT, valign="top", bottom=5, bottom_color=CANVAS)
    tick = {"bg_color": PINK, "border": 1, "border_color": PINK_LINE, "align": "center", "font_size": 14, "font_color": CRIMSON}
    for row, words in ((6, "Refresh now"), (8, "Disconnect")):
        put(row, 4, False, **tick)
        put(row, 5, words, bold=True, bg_color=CARD)
    put(10, 4, f'IF({info("link")}="","",HYPERLINK({info("link")},"Open the site"))', until=5, bold=True, underline=1, font_color=CRIMSON)
    put(12, 4, "Whoever can edit this sheet can confirm proof. Share it with others as Viewer.", until=5, down=13, text_wrap=True, font_color=SOFT, font_size=9)


NAMES = {
    "updated_at": "Home!$H$2", "assign_owner": "Home!$C$15", "assign_until": "Home!$G$15", "assign": "Home!$I$15", "home_said": "Home!$C$16",
    "inbox": f"Inbox!$B$7:$J${6 + WAITING}", "inbox_said": "Inbox!$G$4",
    "results": f"Results!$C$8:${xl_col_to_name(1 + STEPS * 2)}${7 + FUNCTIONS}", "results_said": "Results!$L$4",
    "refresh_now": "Setup!$E$6", "disconnect_now": "Setup!$E$8", "setup_said": "Setup!$E$4",
}  # fmt: skip


def build(parts, path):
    book = Book(path)
    book.facts = {row[0]: row[1] for row in parts["_info"]}
    home(book)
    skills(book)
    inbox(book, parts["inbox"][1:])
    people(book)
    decisions(book)
    results(book, parts["results"])
    setup(book)
    for name in ["_info", "_lists", "_skills", "_people", "_live", "_decisions", "_results"]:
        tab = book.file.add_worksheet(name)
        tab.hide()
        for row, values in enumerate(parts["results"]["rows"] if name == "_results" else parts[name]):
            for column, value in enumerate(values):
                tab.write_string(row, column, value) if isinstance(value, str) else tab.write_number(row, column, value)
    for name, place in NAMES.items():
        book.file.define_name(name, "=" + place)
    book.file.close()


if __name__ == "__main__":
    build(json.loads(Path(sys.argv[1]).read_text())["parts"], sys.argv[2])
