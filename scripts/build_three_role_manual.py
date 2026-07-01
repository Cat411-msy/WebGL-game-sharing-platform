from pathlib import Path
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


OUT = Path(__file__).resolve().parents[1] / "docs" / "游戏互评平台三端使用说明.docx"
BLUE = "2E74B5"
DARK = "1F4D78"
MUTED = "64748B"
LIGHT = "E8EEF5"
NOTE = "F4F6F9"
WARN = "FFF4E5"
RED = "9B1C1C"


def set_font(run, name="Calibri", east="Microsoft YaHei", size=11, bold=None, color=None):
    run.font.name = name
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), east)
    run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color:
        run.font.color.rgb = RGBColor.from_string(color)


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=80, start=120, bottom=80, end=120):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for name, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{name}"))
        if node is None:
            node = OxmlElement(f"w:{name}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def set_table_geometry(table, widths):
    total = sum(widths)
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    tbl_pr = table._tbl.tblPr
    layout = tbl_pr.find(qn("w:tblLayout"))
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tbl_pr.append(layout)
    layout.set(qn("w:type"), "fixed")
    tbl_w = tbl_pr.find(qn("w:tblW"))
    tbl_w.set(qn("w:w"), str(total))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), "120")
    tbl_ind.set(qn("w:type"), "dxa")
    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)
    for row in table.rows:
        for idx, cell in enumerate(row.cells):
            tc_w = cell._tc.get_or_add_tcPr().find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                cell._tc.get_or_add_tcPr().append(tc_w)
            tc_w.set(qn("w:w"), str(widths[idx]))
            tc_w.set(qn("w:type"), "dxa")
            cell.width = Inches(widths[idx] / 1440)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_margins(cell)


def add_numbering(doc):
    numbering = doc.part.numbering_part.element
    existing_abs = [int(x.get(qn("w:abstractNumId"))) for x in numbering.findall(qn("w:abstractNum"))]
    existing_num = [int(x.get(qn("w:numId"))) for x in numbering.findall(qn("w:num"))]
    next_abs = max(existing_abs, default=0) + 1
    next_num = max(existing_num, default=0) + 1

    def make(kind, fmt, text, left=540, hanging=270):
        nonlocal next_abs, next_num
        abs_id, num_id = next_abs, next_num
        next_abs += 1; next_num += 1
        abstract = OxmlElement("w:abstractNum")
        abstract.set(qn("w:abstractNumId"), str(abs_id))
        nsid = OxmlElement("w:nsid"); nsid.set(qn("w:val"), f"A1B2{abs_id:04X}"[-8:]); abstract.append(nsid)
        multi = OxmlElement("w:multiLevelType"); multi.set(qn("w:val"), "singleLevel"); abstract.append(multi)
        lvl = OxmlElement("w:lvl"); lvl.set(qn("w:ilvl"), "0"); abstract.append(lvl)
        start = OxmlElement("w:start"); start.set(qn("w:val"), "1"); lvl.append(start)
        num_fmt = OxmlElement("w:numFmt"); num_fmt.set(qn("w:val"), fmt); lvl.append(num_fmt)
        lvl_text = OxmlElement("w:lvlText"); lvl_text.set(qn("w:val"), text); lvl.append(lvl_text)
        suff = OxmlElement("w:suff"); suff.set(qn("w:val"), "tab"); lvl.append(suff)
        ppr = OxmlElement("w:pPr"); lvl.append(ppr)
        tabs = OxmlElement("w:tabs"); ppr.append(tabs)
        tab = OxmlElement("w:tab"); tab.set(qn("w:val"), "num"); tab.set(qn("w:pos"), str(left)); tabs.append(tab)
        ind = OxmlElement("w:ind"); ind.set(qn("w:left"), str(left)); ind.set(qn("w:hanging"), str(hanging)); ppr.append(ind)
        numbering.append(abstract)
        num = OxmlElement("w:num"); num.set(qn("w:numId"), str(num_id))
        aid = OxmlElement("w:abstractNumId"); aid.set(qn("w:val"), str(abs_id)); num.append(aid)
        numbering.append(num)
        return num_id

    return make("decimal", "decimal", "%1."), make("bullet", "bullet", "•")


def add_list_item(doc, text, num_id, bold_prefix=None):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.25
    num_pr = p._p.get_or_add_pPr().get_or_add_numPr()
    ilvl = OxmlElement("w:ilvl"); ilvl.set(qn("w:val"), "0"); num_pr.append(ilvl)
    num = OxmlElement("w:numId"); num.set(qn("w:val"), str(num_id)); num_pr.append(num)
    if bold_prefix and text.startswith(bold_prefix):
        r = p.add_run(bold_prefix); set_font(r, bold=True)
        r = p.add_run(text[len(bold_prefix):]); set_font(r)
    else:
        r = p.add_run(text); set_font(r)
    return p


def add_note(doc, label, text, fill=NOTE, color=DARK):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.14)
    p.paragraph_format.right_indent = Inches(0.14)
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.2
    p_pr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd"); shd.set(qn("w:fill"), fill); p_pr.append(shd)
    borders = OxmlElement("w:pBdr")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single"); left.set(qn("w:sz"), "18")
    left.set(qn("w:space"), "8"); left.set(qn("w:color"), color)
    borders.append(left); p_pr.append(borders)
    r = p.add_run(label + " "); set_font(r, bold=True, color=color)
    r = p.add_run(text); set_font(r, color="334155")


def add_table(doc, headers, rows, widths):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    set_table_geometry(table, widths)
    for i, value in enumerate(headers):
        cell = table.rows[0].cells[i]
        set_cell_shading(cell, LIGHT)
        p = cell.paragraphs[0]
        r = p.add_run(value); set_font(r, bold=True, color=DARK, size=10)
    set_repeat_table_header(table.rows[0])
    for row_values in rows:
        cells = table.add_row().cells
        for i, value in enumerate(row_values):
            p = cells[i].paragraphs[0]
            r = p.add_run(str(value)); set_font(r, size=9.5)
    set_table_geometry(table, widths)
    doc.add_paragraph().paragraph_format.space_after = Pt(1)
    return table


def h(doc, text, level=1):
    p = doc.add_heading(text, level=level)
    p.paragraph_format.keep_with_next = True
    return p


def body(doc, text, bold_prefix=None):
    p = doc.add_paragraph()
    if bold_prefix and text.startswith(bold_prefix):
        r = p.add_run(bold_prefix); set_font(r, bold=True)
        r = p.add_run(text[len(bold_prefix):]); set_font(r)
    else:
        r = p.add_run(text); set_font(r)
    return p


def page_break(doc):
    doc.add_page_break()


def build():
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Inches(8.5); sec.page_height = Inches(11)
    sec.top_margin = sec.bottom_margin = sec.left_margin = sec.right_margin = Inches(1)
    sec.header_distance = sec.footer_distance = Inches(0.492)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Calibri"; normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
    normal.font.size = Pt(11)
    normal.paragraph_format.space_after = Pt(6); normal.paragraph_format.line_spacing = 1.25
    for name, size, color, before, after in (
        ("Heading 1", 16, BLUE, 18, 10), ("Heading 2", 13, BLUE, 14, 7), ("Heading 3", 12, DARK, 10, 5)
    ):
        s = styles[name]; s.font.name = "Calibri"; s._element.rPr.rFonts.set(qn("w:eastAsia"), "Microsoft YaHei")
        s.font.size = Pt(size); s.font.bold = True; s.font.color.rgb = RGBColor.from_string(color)
        s.paragraph_format.space_before = Pt(before); s.paragraph_format.space_after = Pt(after)

    decimal_id, bullet_id = add_numbering(doc)

    # Header template: report_cover. Compact reference guide preset.
    header = sec.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r = header.add_run("游戏互评平台 · 三端使用说明"); set_font(r, size=8.5, color=MUTED)
    footer = sec.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = footer.add_run("内部使用文档  |  版本 1.0  |  2026-06-24"); set_font(r, size=8.5, color=MUTED)

    # Cover
    p = doc.add_paragraph(); p.paragraph_format.space_before = Pt(110); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("游戏互评平台"); set_font(r, size=32, bold=True, color=DARK)
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_after = Pt(14)
    r = p.add_run("学生端 · 教师端 · 超级管理员端使用说明"); set_font(r, size=18, bold=True, color=BLUE)
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_after = Pt(56)
    r = p.add_run("适用于当前课堂版系统"); set_font(r, size=11, color=MUTED)
    add_note(doc, "文档说明", "本说明按当前系统界面与权限编写。平台地址、账号和初始密码由学校或系统管理员另行提供。", fill=LIGHT)
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_before = Pt(42)
    r = p.add_run("版本 1.0  ·  2026 年 6 月 24 日"); set_font(r, size=10, color=MUTED)

    page_break(doc)
    h(doc, "1. 文档概览", 1)
    body(doc, "本平台用于学生 Unity WebGL 游戏作品的上传、试玩与互评。学生负责上传和评价；教师负责审核、发布和评分数据导出；超级管理员在教师权限基础上管理教师账号。")
    h(doc, "1.1 三端权限速查", 2)
    add_table(doc, ["功能", "学生端", "教师端", "超级管理员端"], [
        ["浏览、试玩已上线游戏", "可以", "可以", "可以"],
        ["上传游戏", "可以", "不可以", "不可以"],
        ["完成有效试玩并评分", "可以", "不可以", "不可以"],
        ["审核、发布、编辑、下架、删除游戏", "不可以", "可以", "可以"],
        ["导出全部评分", "不可以", "可以", "可以"],
        ["创建、禁用、启用、重置教师账号", "不可以", "不可以", "可以"],
    ], [2700, 2200, 2230, 2230])
    h(doc, "1.2 通用登录与退出", 2)
    for text in [
        "打开平台地址，点击右上角“登录”。",
        "输入账号和密码，点击“登录”。系统会根据账号角色显示相应入口。",
        "如系统提示首次登录修改密码，输入当前临时密码和两次新密码后提交；新密码至少 6 个字符。",
        "使用完毕后点击右上角退出图标，清除当前登录状态。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "注意", "会话过期后系统会自动跳回登录页；账号被禁用或密码被重置后，旧会话会失效。", fill=WARN, color="7A5A00")
    h(doc, "1.3 首页与游戏状态", 2)
    add_table(doc, ["状态", "含义", "可执行操作"], [
        ["上传中 / 处理中", "ZIP 正在上传、解压和校验", "等待完成；失败时按提示重新上传"],
        ["待审核", "处理成功，等待教师发布", "教师查看并发布；学生可查看待发布页面"],
        ["已上线", "游戏对外展示并可试玩", "学生试玩评分；教师可编辑或下架"],
        ["失败", "上传或处理未成功", "查看错误原因后重新处理"],
        ["已下线", "停止公开展示", "当前后台没有恢复入口"],
        ["删除中", "正在清理文件和关联数据", "等待完成；失败可稍后重试删除"],
    ], [1450, 3600, 4310])

    page_break(doc)
    h(doc, "2. 学生端使用说明", 1)
    h(doc, "2.1 登录与首页浏览", 2)
    body(doc, "学生账号通常由课堂名单或管理员预先配置。当前登录页不提供公开注册入口；如没有账号或忘记密码，请联系教师或管理员。")
    for text in [
        "登录后，导航栏显示“首页”和“上传游戏”。",
        "在首页浏览作品卡片，按页面提供的分类或状态入口查看作品。",
        "点击已上线游戏进入详情页；点击待发布作品进入预览页。",
    ]: add_list_item(doc, text, decimal_id)
    h(doc, "2.2 上传 Unity WebGL 游戏", 2)
    h(doc, "上传前准备", 3)
    for text in [
        "在 Unity 中切换到 WebGL 平台并完成 Build。",
        "将构建结果整体压缩为 ZIP，确保压缩包内能够找到 index.html，并包含 Build 目录及相关资源文件。",
        "准备 PNG、JPG 或 GIF 格式的封面图。",
        "确认网络稳定；大文件上传期间不要关闭或刷新页面。",
    ]: add_list_item(doc, text, bullet_id)
    h(doc, "上传步骤", 3)
    for text in [
        "点击导航栏“上传游戏”，进入“上传 Unity WebGL 游戏”页面。",
        "填写游戏名称、团队名称、游戏分类、游戏简介和操作玩法。操作玩法需要写清按键、鼠标操作与通关目标。",
        "选择游戏封面，并选择 Unity WebGL ZIP 包。",
        "点击“开始上传”。页面依次显示创建记录、获取 OSS 凭证、上传 ZIP、服务器解压校验等阶段。",
        "等待状态变为“待审核”。此时可点击“查看待发布页面”，但仍需教师发布后才能公开试玩。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "上传链路", "ZIP 由浏览器使用短期凭证直接上传到对象存储。上传中断会显示失败；网络恢复后重新尝试即可。不要重复快速点击上传按钮。", fill=LIGHT)
    h(doc, "2.3 预览待发布作品", 2)
    for text in [
        "待发布页面展示游戏名称、分类、封面、简介及预热数据。",
        "学生登录后可点击“感兴趣”，也可再次点击取消。",
        "待发布阶段不提供正式试玩和评分入口。",
    ]: add_list_item(doc, text, bullet_id)

    h(doc, "2.4 试玩已上线游戏", 2)
    for text in [
        "打开已上线游戏详情页，先阅读“如何游玩”。",
        "点击“开始试玩”，等待 WebGL 资源加载。",
        "需要时使用“重新加载”或“全屏”按钮。",
        "保持游戏页面处于有效试玩状态，页面会显示“有效试玩 x/60 秒”。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "评分资格", "游客可以试玩，但只有登录的学生账号才能累计评分资格。系统确认完成 60 秒有效试玩后，评价区才会解锁。", fill=WARN, color="7A5A00")
    h(doc, "2.5 提交三维评分", 2)
    for text in [
        "完成有效试玩后，在“试玩后评价”区域分别对“玩法创意”“画面表现”“操作体验”评分，每项 1–5 星。",
        "填写评语，建议说明优点、问题和可执行的改进建议。评语不能为空。",
        "确认三项评分和评语完整后，点击“提交评分”。",
        "提交成功后可在下方“公开评价”中查看综合分、三个维度分数和评语。综合分由系统根据三个维度计算。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "提示", "如果评分区仍显示未解锁，请继续试玩并保持页面正常加载；如资源加载失败，先重新加载游戏。", fill=NOTE)

    page_break(doc)
    h(doc, "3. 教师端使用说明", 1)
    h(doc, "3.1 进入教师审核后台", 2)
    for text in [
        "使用教师账号登录；首次登录按提示修改临时密码。",
        "点击导航栏“审核发布”，进入“教师审核后台”。",
        "使用“全部、处理中、失败、待审核、已上线”标签筛选作品。",
    ]: add_list_item(doc, text, decimal_id)
    h(doc, "3.2 审核并发布作品", 2)
    for text in [
        "切换到“待审核”，找到目标游戏。",
        "点击“查看”，核对游戏名称、团队、简介、操作玩法、封面，并确认游戏资源可正常加载。",
        "返回后台点击“发布”，在确认对话框中再次确认。",
        "发布成功后游戏状态变为“已上线”，学生可公开试玩并评分。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "发布前检查", "只有处理成功并进入“待审核”的作品才应发布。若游戏仍在“上传中/处理中”，或处于“失败”状态，不要强行发布。", fill=WARN, color="7A5A00")
    h(doc, "3.3 编辑已上线游戏", 2)
    body(doc, "在“已上线”列表点击“编辑”，可以修改游戏名称、分类、团队名、游戏简介、操作玩法，并可更换封面。完成后点击“保存修改”。")
    h(doc, "3.4 下架与永久删除", 2)
    add_table(doc, ["操作", "影响", "适用场景"], [
        ["下架", "立即停止公开展示；保留文件与评价数据；当前后台不提供恢复入口", "内容需要停止展示，但仍需保留数据"],
        ["永久删除", "清理封面、ZIP、WebGL 文件、评价、试玩、上传和处理记录；不可恢复", "作品及其全部关联数据均不再需要"],
    ], [1800, 4600, 2960])
    for text in [
        "下架：在已上线作品右侧点击“下架”，阅读提示后确认。",
        "永久删除：点击“永久删除”，核对游戏名称和影响范围后确认。",
        "若永久删除失败，游戏会保持不可公开状态；稍后可重试删除。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "高风险操作", "下架没有恢复入口；永久删除不可撤销。执行前请确认是否已导出评分数据，并避免误选同名作品。", fill="FDECEC", color=RED)
    h(doc, "3.5 导出评分数据", 2)
    for text in [
        "进入“作品审核”页面，点击右上角“导出全部评分”。",
        "浏览器下载《游戏评分汇总.xlsx》。",
        "工作簿包含学生评分明细和游戏评分排名；明细按姓名分组并按评分时间排列，排名按综合评分及评价数排序。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "权限边界", "教师不能上传游戏，也不能创建或管理教师账号。当前教师后台未提供学生账号列表、批量导入或公告/系统设置入口。", fill=LIGHT)

    page_break(doc)
    h(doc, "4. 超级管理员端使用说明", 1)
    body(doc, "超级管理员拥有教师端全部作品审核与评分导出能力，并额外拥有教师账号管理入口。")
    h(doc, "4.1 作品管理", 2)
    body(doc, "点击“审核发布”进入“超级管理员后台”。作品审核、发布、编辑、下架、永久删除和评分导出的操作与教师端一致，详见第 3 章。")
    h(doc, "4.2 创建教师账号", 2)
    for text in [
        "点击顶部“教师管理”，或使用导航栏“教师管理”入口。",
        "填写教师账号、教师姓名和临时密码。临时密码至少 6 个字符。",
        "点击“创建教师”。创建成功后，账号会显示在“本次创建的教师”列表中。",
        "将账号和临时密码通过安全渠道交给教师。教师首次登录必须修改密码。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "界面范围", "“本次创建的教师”仅显示当前页面会话中新创建的教师。刷新页面后列表会清空，但已创建的教师账号仍然有效。", fill=WARN, color="7A5A00")
    h(doc, "4.3 禁用或启用教师", 2)
    for text in [
        "在“本次创建的教师”列表找到目标教师。",
        "点击“禁用”后，该教师不能继续使用账号，现有会话会失效。",
        "需要恢复时点击“启用”。",
    ]: add_list_item(doc, text, decimal_id)
    h(doc, "4.4 重置教师密码", 2)
    for text in [
        "在目标教师下方输入新的临时密码，至少 6 个字符。",
        "点击“重置密码”。旧密码和旧会话立即失效。",
        "将临时密码安全告知教师；教师再次登录后必须修改密码。",
    ]: add_list_item(doc, text, decimal_id)
    add_note(doc, "安全建议", "不要在群聊、公开文档或仓库中保存超级管理员密码。教师临时密码应一次性传递，并要求及时修改。", fill="FDECEC", color=RED)
    h(doc, "4.5 权限限制", 2)
    for text in [
        "超级管理员不能通过当前页面上传学生作品。",
        "当前教师管理页不提供全量教师检索，仅能直接操作本次创建列表中的教师。",
        "超级管理员密码不能通过教师管理页面重置。",
    ]: add_list_item(doc, text, bullet_id)

    page_break(doc)
    h(doc, "5. 常见问题与处理", 1)
    add_table(doc, ["问题", "建议处理方式"], [
        ["无法登录", "核对账号和密码；确认账号未被禁用；如使用临时密码，按提示完成首次改密。"],
        ["登录后又返回登录页", "会话可能已过期、密码被重置或账号被禁用，请重新登录并联系管理员确认。"],
        ["上传 ZIP 失败", "确认网络稳定、ZIP 结构包含 index.html 和 Build 资源；恢复网络后重新尝试。"],
        ["一直显示处理中", "耐心等待服务器解压校验；不要关闭页面。长时间无进展时联系管理员查看处理状态。"],
        ["游戏无法加载", "确认浏览器支持 WebGL，尝试重新加载；教师发布前应验证 HTML、JS、WASM、DATA/UNITYWEB 资源均可访问。"],
        ["试玩满 60 秒仍不能评分", "确保使用学生账号并点击“开始试玩”；保持游戏正常加载，等待服务器确认有效时长。"],
        ["评分提交失败", "确认三个维度均已评分、评语不为空且试玩资格已解锁；刷新状态后重试。"],
        ["发布失败", "确认作品状态为待审核且 WebGL 处理成功；查看页面错误提示。"],
        ["导出失败", "检查浏览器下载权限和网络；稍后重试，仍失败时联系技术支持。"],
        ["误下架或误删除", "下架当前无恢复入口；永久删除不可恢复。立即联系技术支持评估备份情况。"],
    ], [2700, 6660])
    h(doc, "5.1 推荐浏览器与操作习惯", 2)
    for text in [
        "推荐使用最新版 Chrome 或 Edge；确保启用 WebGL、JavaScript 和文件下载权限。",
        "上传和处理大文件时保持网络稳定，不要关闭标签页或重复提交。",
        "在公共电脑使用后务必退出登录，不要让浏览器保存管理员密码。",
        "执行下架、永久删除、禁用账号和重置密码前，认真阅读二次确认信息。",
    ]: add_list_item(doc, text, bullet_id)
    h(doc, "5.2 联系支持时应提供的信息", 2)
    for text in [
        "账号角色（学生、教师或超级管理员），不要提供密码。",
        "发生问题的页面、游戏名称及游戏 ID。",
        "操作时间、错误提示完整文字和截图。",
        "上传问题请补充 ZIP 文件大小和 Unity WebGL 构建版本。",
    ]: add_list_item(doc, text, bullet_id)

    # Core properties
    doc.core_properties.title = "游戏互评平台三端使用说明"
    doc.core_properties.subject = "学生端、教师端、超级管理员端使用指南"
    doc.core_properties.author = "游戏互评平台项目组"
    doc.core_properties.keywords = "学生端, 教师端, 超级管理员端, 使用说明"
    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUT)
    print(OUT)


if __name__ == "__main__":
    build()
