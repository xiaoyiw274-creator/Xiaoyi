// 一键备份 / 一键搬家 (Backup & Migrate)
// 把所有角色卡 + 聊天记录 + 世界书导出成一个备份文件；
// 在另一个酒馆（比如官方版）上一键还原。给被弃坑的打包版酒馆留一条后路。
// 独立版：只包含这一个功能，可与其他小翼插件分开安装。

import { getContext } from '../../../extensions.js';
import { getRequestHeaders, getCharacters } from '../../../../script.js';
import { world_names } from '../../../world-info.js';

const MODULE_NAME = 'xiaoyi-backup';
const BACKUP_VERSION = 1;

function setProgress(text) {
    $('#xbk-progress').text(text);
}

async function api(url, body) {
    const res = await fetch(url, {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${url} 返回 ${res.status}`);
    return await res.json();
}

// ---------- 导出 ----------

async function fetchChatsOfCharacter(char) {
    const avatarUrl = char.avatar;
    let list;
    try {
        list = await api('/api/characters/chats', { avatar_url: avatarUrl });
    } catch {
        return [];
    }
    const entries = Array.isArray(list) ? list : Object.values(list ?? {});
    const chats = [];
    for (const entry of entries) {
        const rawName = String(entry?.file_name ?? '');
        if (!rawName) continue;
        const fileName = rawName.replace(/\.jsonl$/i, '');
        try {
            const messages = await api('/api/chats/get', {
                ch_name: char.name,
                file_name: fileName,
                avatar_url: avatarUrl,
            });
            if (Array.isArray(messages)) {
                chats.push({ file_name: fileName, messages });
            }
        } catch (err) {
            console.warn(`[${MODULE_NAME}] 读取聊天失败：${char.name}/${fileName}`, err);
        }
    }
    return chats;
}

async function exportAll() {
    const ctx = getContext();
    const characters = ctx.characters ?? [];
    if (characters.length === 0) {
        toastr.warning('没有角色可以备份', '一键搬家');
        return;
    }

    const backup = {
        format: 'xiaoyi-tavern-backup',
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        characters: [],
        worldbooks: [],
    };

    let chatCount = 0;
    for (let i = 0; i < characters.length; i++) {
        const char = characters[i];
        setProgress(`正在备份角色 ${i + 1}/${characters.length}：${char.name}`);
        const chats = await fetchChatsOfCharacter(char);
        chatCount += chats.length;
        backup.characters.push({
            name: char.name,
            avatar: char.avatar,
            card: {
                spec: 'chara_card_v2',
                spec_version: '2.0',
                data: char.data ?? {
                    name: char.name,
                    description: char.description ?? '',
                    personality: char.personality ?? '',
                    scenario: char.scenario ?? '',
                    first_mes: char.first_mes ?? '',
                    mes_example: char.mes_example ?? '',
                },
            },
            chats,
        });
    }

    const names = Array.isArray(world_names) ? world_names : [];
    for (let i = 0; i < names.length; i++) {
        setProgress(`正在备份世界书 ${i + 1}/${names.length}：${names[i]}`);
        try {
            const data = await api('/api/worldinfo/get', { name: names[i] });
            backup.worldbooks.push({ name: names[i], data });
        } catch (err) {
            console.warn(`[${MODULE_NAME}] 读取世界书失败：${names[i]}`, err);
        }
    }

    setProgress('正在打包...');
    const json = JSON.stringify(backup);
    const stamp = new Date().toISOString().slice(0, 10);
    const ok = downloadText(json, `xiaoyi-backup-${stamp}.json`);
    setProgress('');

    const summary = `${backup.characters.length} 个角色、${chatCount} 段聊天、${backup.worldbooks.length} 本世界书`;
    if (ok) {
        toastr.success(`备份完成：${summary}。请确认文件已保存到「文件」App。`, '一键搬家', { timeOut: 8000 });
    } else {
        toastr.warning(`已生成备份（${summary}），但这个壳可能不支持下载，已弹出文本框，请全选复制后存成 .json 文件`, '一键搬家', { timeOut: 10000 });
    }
}

function downloadText(text, filename) {
    try {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 5000);
        return true;
    } catch (err) {
        console.warn(`[${MODULE_NAME}] 下载失败，改用文本框`, err);
        showTextFallback(text);
        return false;
    }
}

function showTextFallback(text) {
    $('#xbk-fallback').remove();
    const overlay = $(`
        <div id="xbk-fallback">
            <div class="xbk-fallback-box">
                <div><b>手动保存备份</b>（全选复制，存成 .json 文件）</div>
                <textarea readonly></textarea>
                <div class="menu_button xbk-fallback-close">关闭</div>
            </div>
        </div>`);
    overlay.find('textarea').val(text);
    overlay.find('.xbk-fallback-close').on('click', () => overlay.remove());
    $('body').append(overlay);
}

// ---------- 还原 ----------

async function importCharacter(entry) {
    const cardJson = JSON.stringify(entry.card);
    const form = new FormData();
    form.append('avatar', new File([cardJson], `${entry.name}.json`, { type: 'application/json' }));
    form.append('file_type', 'json');

    const headers = getRequestHeaders();
    delete headers['Content-Type']; // FormData 自带边界

    const res = await fetch('/api/characters/import', { method: 'POST', headers, body: form });
    if (!res.ok) throw new Error(`导入角色失败（${res.status}）`);
    const data = await res.json();
    const fileName = String(data?.file_name ?? '');
    if (!fileName) throw new Error('服务器没有返回新角色的文件名');
    return `${fileName}.png`;
}

async function importChats(entry, newAvatar) {
    let done = 0;
    for (const chat of entry.chats ?? []) {
        try {
            await api('/api/chats/save', {
                ch_name: entry.name,
                file_name: chat.file_name,
                chat: chat.messages,
                avatar_url: newAvatar,
            });
            done++;
        } catch (err) {
            console.warn(`[${MODULE_NAME}] 恢复聊天失败：${entry.name}/${chat.file_name}`, err);
        }
    }
    return done;
}

async function restoreAll(backup) {
    if (backup?.format !== 'xiaoyi-tavern-backup' || !Array.isArray(backup.characters)) {
        throw new Error('这不是本扩展生成的备份文件');
    }

    let charOk = 0, chatOk = 0, worldOk = 0;
    const failures = [];

    for (let i = 0; i < backup.characters.length; i++) {
        const entry = backup.characters[i];
        setProgress(`正在还原角色 ${i + 1}/${backup.characters.length}：${entry.name}`);
        try {
            const newAvatar = await importCharacter(entry);
            charOk++;
            chatOk += await importChats(entry, newAvatar);
        } catch (err) {
            console.error(`[${MODULE_NAME}]`, err);
            failures.push(entry.name);
        }
    }

    const worldbooks = backup.worldbooks ?? [];
    for (let i = 0; i < worldbooks.length; i++) {
        setProgress(`正在还原世界书 ${i + 1}/${worldbooks.length}：${worldbooks[i].name}`);
        try {
            await api('/api/worldinfo/edit', { name: worldbooks[i].name, data: worldbooks[i].data });
            worldOk++;
        } catch (err) {
            console.warn(`[${MODULE_NAME}] 恢复世界书失败：${worldbooks[i].name}`, err);
        }
    }

    setProgress('');
    await getCharacters();

    let msg = `还原完成：${charOk} 个角色、${chatOk} 段聊天、${worldOk} 本世界书。`;
    if (failures.length) msg += `\n失败：${failures.join('、')}`;
    msg += '\n刷新页面后生效。';
    toastr.success(msg, '一键搬家', { timeOut: 10000 });
}

// ---------- UI ----------

function settingsHtml() {
    return `
    <div id="xbk-settings">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>📦 一键搬家（备份 / 还原）</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <p>把<b>所有角色卡 + 全部聊天记录 + 全部世界书</b>打包成一个 .json 备份文件。搬去官方酒馆时，在新酒馆装上本扩展，点还原即可。平时也建议定期备份，防止 App 出问题带走数据。</p>
                <div class="xbk-buttons">
                    <div id="xbk-export" class="menu_button">📤 全量备份并下载</div>
                    <div id="xbk-import" class="menu_button">📥 从备份文件还原</div>
                </div>
                <div id="xbk-progress" class="xbk-progress"></div>
                <small>
                    · 备份不含：API 密钥、预设、正则脚本、用户人设（这些请手动重新设置）<br>
                    · 还原时重名角色会自动加序号，不会覆盖已有数据<br>
                    · 头像图片不在备份里，还原后的角色是默认头像，卡内容完整
                </small>
            </div>
        </div>
    </div>`;
}

function bindUi() {
    $('#xbk-export').on('click', async () => {
        try {
            await exportAll();
        } catch (err) {
            console.error(`[${MODULE_NAME}]`, err);
            setProgress('');
            toastr.error(String(err?.message ?? err), '备份失败');
        }
    });

    const input = $('<input type="file" id="xbk-file" accept=".json" style="display:none">');
    $('body').append(input);
    input.on('change', async function () {
        const file = this.files?.[0];
        $(this).val('');
        if (!file) return;
        try {
            const backup = JSON.parse(await file.text());
            await restoreAll(backup);
        } catch (err) {
            console.error(`[${MODULE_NAME}]`, err);
            setProgress('');
            toastr.error(String(err?.message ?? err), '还原失败');
        }
    });
    $('#xbk-import').on('click', () => input.trigger('click'));
}

jQuery(async () => {
    const container = $('#extensions_settings2').length ? $('#extensions_settings2') : $('#extensions_settings');
    container.append(settingsHtml());
    bindUi();
    console.log(`[${MODULE_NAME}] loaded`);
});
