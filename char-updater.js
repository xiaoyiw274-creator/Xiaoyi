// 角色卡更新器 (Char Card Updater)
// 导入新版本角色卡（PNG/JSON），原地覆盖已有角色的卡数据，保留全部聊天记录。
// 原理：聊天记录跟着头像文件名走；通过 /api/characters/merge-attributes 只更新
// 卡数据、不动头像文件名，所以历史不丢。手机网页端也能用。

import { getContext } from '../../../extensions.js';
import { getRequestHeaders, getCharacters } from '../../../../script.js';

const MODULE_NAME = 'xiaoyi-char-updater';

// ---------- 读取卡文件 ----------

async function extractCardFromPng(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);
    const sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    for (let i = 0; i < 8; i++) {
        if (bytes[i] !== sig[i]) throw new Error('不是有效的 PNG 文件');
    }

    const texts = {};
    let pos = 8;
    while (pos + 12 <= bytes.length) {
        const len = view.getUint32(pos);
        const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
        const dataStart = pos + 8;
        if (type === 'tEXt' && dataStart + len <= bytes.length) {
            const chunk = bytes.subarray(dataStart, dataStart + len);
            const nul = chunk.indexOf(0);
            if (nul > 0) {
                const keyword = new TextDecoder('latin1').decode(chunk.subarray(0, nul));
                texts[keyword.toLowerCase()] = new TextDecoder('latin1').decode(chunk.subarray(nul + 1));
            }
        }
        if (type === 'IEND') break;
        pos = dataStart + len + 4;
    }

    const raw = texts['ccv3'] ?? texts['chara'];
    if (!raw) throw new Error('这张 PNG 里没有角色卡数据（chara / ccv3 块）');

    const jsonStr = new TextDecoder('utf-8').decode(Uint8Array.from(atob(raw.replace(/\s/g, '')), c => c.charCodeAt(0)));
    return JSON.parse(jsonStr);
}

async function readCardFile(file) {
    if (file.name.toLowerCase().endsWith('.json')) {
        return JSON.parse(await file.text());
    }
    return await extractCardFromPng(await file.arrayBuffer());
}

// v1（平铺）/ v2 / v3 卡统一成 v2 data 结构
function normalizeCard(card) {
    const data = (card?.data && typeof card.data === 'object') ? card.data : card;
    if (!data || typeof data.name !== 'string' || data.name.length === 0) {
        throw new Error('卡数据里没有角色名，无法识别');
    }
    const v2 = {
        name: data.name,
        description: data.description ?? '',
        personality: data.personality ?? '',
        scenario: data.scenario ?? '',
        first_mes: data.first_mes ?? '',
        mes_example: data.mes_example ?? '',
        creator_notes: data.creator_notes ?? data.creatorcomment ?? '',
        system_prompt: data.system_prompt ?? '',
        post_history_instructions: data.post_history_instructions ?? '',
        tags: Array.isArray(data.tags) ? data.tags : [],
        creator: data.creator ?? '',
        character_version: data.character_version ?? '',
        alternate_greetings: Array.isArray(data.alternate_greetings) ? data.alternate_greetings : [],
        extensions: (data.extensions && typeof data.extensions === 'object') ? data.extensions : {},
    };
    if (data.character_book && typeof data.character_book === 'object') {
        v2.character_book = data.character_book;
    }
    if (Array.isArray(data.group_only_greetings)) {
        v2.group_only_greetings = data.group_only_greetings;
    }
    return v2;
}

// ---------- 网页内确认框 ----------
// 不用原生 confirm()：iOS 打包版的 WebView 往往没实现原生弹窗，一调用就闪退

function showConfirm(title, text) {
    return new Promise((resolve) => {
        $('#xcu-confirm').remove();
        const lines = String(text).split('\n').map(l => `<div>${escapeHtml(l) || '&nbsp;'}</div>`).join('');
        const overlay = $(`
            <div id="xcu-confirm">
                <div class="xcu-confirm-box">
                    <div class="xcu-confirm-title">${escapeHtml(title)}</div>
                    <div class="xcu-confirm-text">${lines}</div>
                    <div class="xcu-confirm-buttons">
                        <div id="xcu-confirm-ok" class="menu_button">✅ 确定</div>
                        <div id="xcu-confirm-cancel" class="menu_button">❌ 取消</div>
                    </div>
                </div>
            </div>`);
        $('body').append(overlay);
        const done = (result) => { overlay.remove(); resolve(result); };
        overlay.find('#xcu-confirm-ok').on('click', () => done(true));
        overlay.find('#xcu-confirm-cancel').on('click', () => done(false));
    });
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ---------- 更新 ----------

function getCurrentCharacter() {
    const ctx = getContext();
    if (ctx.groupId) return null;
    return ctx.characters?.[ctx.characterId] ?? null;
}

async function updateCharacter(target, v2) {
    const payload = {
        avatar: target.avatar,
        // v1 顶层镜像字段，保持卡文件新旧格式一致
        name: v2.name,
        description: v2.description,
        personality: v2.personality,
        scenario: v2.scenario,
        first_mes: v2.first_mes,
        mes_example: v2.mes_example,
        creatorcomment: v2.creator_notes,
        tags: v2.tags,
        // v2 数据整体合并（数组字段为整体替换）
        data: v2,
    };
    if (typeof v2.extensions.talkativeness !== 'undefined') {
        payload.talkativeness = v2.extensions.talkativeness;
    }

    const res = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(payload),
    });
    if (!res.ok) {
        const err = await res.text().catch(() => '');
        throw new Error(`服务器返回 ${res.status}：${err || '更新失败'}`);
    }
}

async function refreshAfterUpdate(avatar) {
    const ctx = getContext();
    await getCharacters();
    // 名字可能变了导致列表顺序变化，按头像文件名重新定位并选中，刷新界面状态
    try {
        const newId = ctx.characters.findIndex(c => c.avatar === avatar);
        if (newId !== -1 && typeof ctx.selectCharacterById === 'function') {
            await ctx.selectCharacterById(newId);
        }
    } catch (err) {
        console.warn(`[${MODULE_NAME}] 重新选中角色失败（不影响更新结果）`, err);
    }
}

function buildConfirmText(target, v2) {
    const lines = [];
    lines.push('确认用新卡覆盖这个角色吗？聊天记录会保留。');
    lines.push('');
    if (target.name !== v2.name) {
        lines.push(`角色名：${target.name} → ${v2.name}`);
    } else {
        lines.push(`角色：${target.name}`);
    }
    const oldVer = target.data?.character_version || '（无版本号）';
    const newVer = v2.character_version || '（无版本号）';
    lines.push(`版本：${oldVer} → ${newVer}`);
    lines.push('');
    lines.push('将替换：描述、性格、场景、开场白、示例对话、备用开场白、标签' + (v2.character_book ? '、内嵌世界书' : ''));
    lines.push('保留：全部聊天记录、头像图片、收藏状态');
    return lines.join('\n');
}

async function runUpdateFlow(file) {
    const target = getCurrentCharacter();
    if (!target) {
        toastr.warning('请先打开要更新的角色的聊天（群聊里不能用）', '角色卡更新');
        return;
    }

    let v2;
    try {
        v2 = normalizeCard(await readCardFile(file));
    } catch (err) {
        console.error(`[${MODULE_NAME}]`, err);
        toastr.error(String(err?.message ?? err), '角色卡更新：读取新卡失败');
        return;
    }

    if (v2.name !== target.name) {
        const sameCard = await showConfirm('角色名不一致', `新卡的角色名是「${v2.name}」，当前角色是「${target.name}」。\n确定是同一张卡的新版本吗？`);
        if (!sameCard) return;
    }
    const ok = await showConfirm('更新角色卡', buildConfirmText(target, v2));
    if (!ok) return;

    try {
        const avatar = target.avatar;
        await updateCharacter(target, v2);
        await refreshAfterUpdate(avatar);
        toastr.success(`「${v2.name}」已更新到新版本，聊天记录未受影响。\n（头像图片不变，要换图可在角色编辑页点头像更换）`, '角色卡更新', { timeOut: 6000 });
    } catch (err) {
        console.error(`[${MODULE_NAME}]`, err);
        toastr.error(String(err?.message ?? err), '角色卡更新失败');
    }
}

// ---------- UI ----------

function ensureFileInput() {
    if ($('#xcu-file').length) return;
    const input = $('<input type="file" id="xcu-file" accept=".png,.json" style="display:none">');
    $('body').append(input);
    input.on('change', async function () {
        const file = this.files?.[0];
        $(this).val('');
        if (!file) return;
        try {
            await runUpdateFlow(file);
        } catch (err) {
            console.error(`[${MODULE_NAME}]`, err);
            toastr.error(String(err?.message ?? err), '角色卡更新出错');
        }
    });
}

function pickFile() {
    ensureFileInput();
    $('#xcu-file').trigger('click');
}

function addMenuButton() {
    const button = $(`
        <div id="xcu-menu-item" class="list-group-item flex-container flexGap5 interactable" tabindex="0">
            <div class="fa-solid fa-file-arrow-up extensionsMenuExtensionButton"></div>
            <span>更新角色卡（保留聊天）</span>
        </div>`);
    button.on('click', pickFile);
    $('#extensionsMenu').append(button);
}

function settingsHtml() {
    return `
    <div id="xcu-settings">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>🔄 角色卡更新器</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <p>拿到卡的新版本后，<b>先打开这个角色的聊天</b>，再点下面的按钮（或魔杖菜单里的「更新角色卡」），选择新卡文件（PNG 或 JSON），即可原地覆盖更新——<b>聊天记录全部保留</b>，不会多出「角色 (2)」这种重复角色。</p>
                <div id="xcu-pick" class="menu_button">📂 选择新卡文件，更新当前角色</div>
                <small>
                    · 支持 v1 / v2 / v3 角色卡（PNG 内嵌或纯 JSON）<br>
                    · 替换：描述、性格、场景、开场白、示例对话、备用开场白、标签、内嵌世界书<br>
                    · 保留：聊天记录、头像图片、收藏状态（换头像请去角色编辑页点头像）<br>
                    · 新卡里删掉的字段不会被删除，只同步新增和修改
                </small>
            </div>
        </div>
    </div>`;
}

// ---------- 初始化 ----------

jQuery(async () => {
    const container = $('#extensions_settings2').length ? $('#extensions_settings2') : $('#extensions_settings');
    container.append(settingsHtml());
    $('#xcu-pick').on('click', pickFile);
    addMenuButton();
    ensureFileInput();
    console.log(`[${MODULE_NAME}] loaded`);
});
