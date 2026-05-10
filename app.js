$(function () {
  const STORAGE_KEY = 'countdown.timers.v1';
  const SORT_KEY = 'countdown.sort.v1';
  const SOUND_KEY = 'countdown.sound.v1';
  const VOLUME_KEY = 'countdown.volume.v1';

  const VOLUME_LEVELS = { high: 0.8, medium: 0.4, low: 0.15 };
  const SOUND_TYPES = ['beep', 'double', 'triple', 'alarm', 'arpeggio', 'chime'];

  let state = loadState();
  let editingId = null;
  let sortBy = localStorage.getItem(SORT_KEY) || 'created';
  let soundType = localStorage.getItem(SOUND_KEY) || 'beep';
  let volumeLevel = localStorage.getItem(VOLUME_KEY) || 'medium';
  if (!SOUND_TYPES.includes(soundType)) soundType = 'beep';
  if (!VOLUME_LEVELS[volumeLevel]) volumeLevel = 'medium';

  $('#sort-by').val(sortBy);
  $('#sound-type').val(soundType);
  $('#sound-volume').val(volumeLevel);
  render();
  updateStatusStrip();
  setInterval(tickAll, 1000);

  $('.tabs').on('click', '.tab', function () {
    const target = $(this).data('tab');
    $('.tab').removeClass('is-active').attr('aria-selected', 'false');
    $(this).addClass('is-active').attr('aria-selected', 'true');
    $('.tab-panel').removeClass('is-active').attr('hidden', true);
    $('#tab-' + target).addClass('is-active').removeAttr('hidden');
  });

  $('#cmd-tbody').on('click', '.btn-copy', function () {
    const $btn = $(this);
    const cmd = $btn.data('cmd');
    const done = function () {
      const original = $btn.text();
      $btn.addClass('copied').text('已複製');
      setTimeout(function () { $btn.removeClass('copied').text(original); }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(cmd).then(done, function () { fallbackCopy(cmd); done(); });
    } else {
      fallbackCopy(cmd);
      done();
    }
  });

  function fallbackCopy(text) {
    const $ta = $('<textarea>').val(text).css({ position: 'fixed', top: 0, left: 0, opacity: 0 }).appendTo('body');
    $ta[0].select();
    try { document.execCommand('copy'); } catch (e) {}
    $ta.remove();
  }

  $('#add-form').on('submit', function (e) {
    e.preventDefault();
    const channel = $('#channel').val().trim();
    const minutes = parseField('#minutes');
    const err = validate(channel, minutes, null);
    if (err) return showError(err);

    state.push({
      id: cryptoId(),
      channel: channel,
      minutes: minutes,
      endAt: Date.now() + minutes * 60 * 1000,
      triggered: false
    });
    saveState();
    showError('');
    $('#channel, #minutes').val('');
    $('#channel').focus();
    requestNotifyPermission();
    render();
    updateStatusStrip();
  });

  $('#reset').on('click', function () {
    $('#channel, #minutes').val('');
    showError('');
    $('#channel').focus();
  });

  $('#sort-by').on('change', function () {
    sortBy = $(this).val();
    localStorage.setItem(SORT_KEY, sortBy);
    render();
  });

  $('#sound-type').on('change', function () {
    soundType = $(this).val();
    localStorage.setItem(SOUND_KEY, soundType);
    playSound();
  });

  $('#sound-volume').on('change', function () {
    volumeLevel = $(this).val();
    localStorage.setItem(VOLUME_KEY, volumeLevel);
    playSound();
  });

  $('#test-sound').on('click', function () {
    playSound();
  });

  $('#clear-all').on('click', function () {
    if (state.length === 0) return;
    if (!confirm(`確定要清除全部 ${state.length} 筆計時嗎？`)) return;
    state = [];
    editingId = null;
    saveState();
    render();
    updateStatusStrip();
  });

  $('#timers').on('click', '.btn-edit', function () {
    editingId = $(this).closest('li').data('id');
    render();
    $('.timer-row.editing .edit-channel').focus();
  });

  $('#timers').on('click', '.btn-delete', function () {
    const id = $(this).closest('li').data('id');
    state = state.filter(t => t.id !== id);
    if (editingId === id) editingId = null;
    saveState();
    render();
    updateStatusStrip();
  });

  $('#timers').on('click', '.btn-cancel', function () {
    editingId = null;
    render();
  });

  $('#timers').on('submit', '.edit-form', function (e) {
    e.preventDefault();
    const $row = $(this).closest('li');
    const id = $row.data('id');
    const channel = $row.find('.edit-channel').val().trim();
    const minutes = parseInt($row.find('.edit-minutes').val(), 10);
    const err = validate(channel, minutes, id);
    if (err) {
      $row.find('.row-error').text(err);
      return;
    }
    const t = state.find(x => x.id === id);
    t.channel = channel;
    t.minutes = minutes;
    t.endAt = Date.now() + minutes * 60 * 1000;
    t.triggered = false;
    editingId = null;
    saveState();
    render();
    updateStatusStrip();
  });

  function parseField(sel) {
    const v = $(sel).val();
    if (v === '' || v == null) return NaN;
    return parseInt(v, 10);
  }

  function validate(channel, minutes, ignoreId) {
    if (typeof channel !== 'string' || channel.length === 0) return '頻道不能為空';
    if (!Number.isInteger(minutes) || minutes < 1) return '倒數分鐘必須為大於 0 的整數';
    const dup = state.some(t => t.channel === channel && t.id !== ignoreId);
    if (dup) return `頻道 ${channel} 已存在`;
    return null;
  }

  function showError(msg) {
    $('#add-error').text(msg || '');
  }

  function render() {
    const $ul = $('#timers').empty();
    $('#clear-all').prop('disabled', state.length === 0);
    if (state.length === 0) {
      $('#empty').show();
      return;
    }
    $('#empty').hide();

    sortedView().forEach(t => {
      const $li = $('<li>').addClass('timer-row').attr('data-id', t.id);
      $li.css('--row-accent', channelAccent(t.channel));

      if (t.id === editingId) {
        $li.addClass('editing');
        const $form = $('<form>').addClass('edit-form');
        $('<label>').append(
          $('<span>').text('CH 頻道'),
          $('<input type="text" required>')
            .addClass('edit-channel')
            .val(t.channel)
        ).appendTo($form);
        $('<label>').append(
          $('<span>').text('MIN 分'),
          $('<input type="number" min="1" step="1" required>')
            .addClass('edit-minutes')
            .val(t.minutes)
        ).appendTo($form);
        $('<button type="submit">').text('儲存 SAVE').appendTo($form);
        $('<button type="button">').addClass('btn-cancel').text('取消 CANCEL').appendTo($form);
        $('<p>').addClass('row-error').appendTo($form);
        $li.append($form);
      } else {
        const remaining = Math.max(0, t.endAt - Date.now());
        if (remaining === 0) $li.addClass('ended');

        const $tag = $('<span>').addClass('channel-tag');
        $('<span>').addClass('ch-label').text('CH 頻道').appendTo($tag);
        $('<span>').addClass('ch-num').text(String(t.channel).padStart(2, '0')).appendTo($tag);
        $tag.appendTo($li);

        $('<span>').addClass('remaining').text(formatMMSS(remaining)).appendTo($li);

        const $meta = $('<span>').addClass('total-meta');
        $('<span>').text('TOTAL').appendTo($meta);
        $('<b>').text(`${t.minutes} MIN`).appendTo($meta);
        $meta.appendTo($li);

        $('<button type="button">').addClass('btn-row btn-edit').text('編輯 EDIT').appendTo($li);
        $('<button type="button">').addClass('btn-row danger btn-delete').text('刪除 DEL').appendTo($li);
      }
      $ul.append($li);
    });
  }

  function sortedView() {
    const arr = state.slice();
    const now = Date.now();
    switch (sortBy) {
      case 'channel-asc':
        arr.sort((a, b) => a.channel - b.channel);
        break;
      case 'channel-desc':
        arr.sort((a, b) => b.channel - a.channel);
        break;
      case 'remaining-asc':
        arr.sort((a, b) => Math.max(0, a.endAt - now) - Math.max(0, b.endAt - now));
        break;
      case 'remaining-desc':
        arr.sort((a, b) => Math.max(0, b.endAt - now) - Math.max(0, a.endAt - now));
        break;
    }
    return arr;
  }

  function tickAll() {
    const now = Date.now();
    let changed = false;
    const sortByRemaining = sortBy === 'remaining-asc' || sortBy === 'remaining-desc';

    state.forEach(t => {
      const remaining = Math.max(0, t.endAt - now);
      if (t.id !== editingId) {
        const $li = $(`#timers li[data-id="${t.id}"]`);
        if ($li.length) {
          $li.find('.remaining').text(formatMMSS(remaining));
          if (remaining === 0) $li.addClass('ended');
        }
      }
      if (remaining === 0 && !t.triggered) {
        t.triggered = true;
        changed = true;
        fireAlert(t);
      }
    });
    if (changed) saveState();
    if (sortByRemaining && editingId === null && state.length > 1) reorderDom();
    updateStatusStrip();
  }

  function reorderDom() {
    const $ul = $('#timers');
    const ordered = sortedView();
    const orderedIds = ordered.map(t => t.id);
    const currentIds = $ul.find('li').get().map(el => $(el).data('id'));

    if (orderedIds.every((id, i) => id === currentIds[i])) return;

    ordered.forEach(t => {
      $ul.append($ul.find(`li[data-id="${t.id}"]`));
    });
  }

  function fireAlert(t) {
    playSound();
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('倒數結束', { body: `頻道 ${t.channel} 時間到` });
      } catch (_) {
        // Some browsers throw on construct without service worker; ignore.
      }
    }
  }

  let audioCtx = null;
  function playSound() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const peak = VOLUME_LEVELS[volumeLevel] || VOLUME_LEVELS.medium;
      const t0 = audioCtx.currentTime;
      switch (soundType) {
        case 'double':
          tone(t0,        0.18, 880,  peak, 'sine');
          tone(t0 + 0.25, 0.18, 880,  peak, 'sine');
          break;
        case 'triple':
          tone(t0,       0.12, 1046, peak, 'square');
          tone(t0 + 0.18, 0.12, 1046, peak, 'square');
          tone(t0 + 0.36, 0.12, 1046, peak, 'square');
          break;
        case 'alarm':
          for (let i = 0; i < 4; i++) {
            tone(t0 + i * 0.35,        0.18, 1200, peak, 'sawtooth');
            tone(t0 + i * 0.35 + 0.18, 0.15, 800,  peak, 'sawtooth');
          }
          break;
        case 'arpeggio': {
          const notes = [523.25, 659.25, 783.99, 1046.5];
          notes.forEach((f, i) => tone(t0 + i * 0.12, 0.18, f, peak, 'triangle'));
          break;
        }
        case 'chime': {
          const notes = [1318.5, 1108.7, 880, 659.25];
          notes.forEach((f, i) => tone(t0 + i * 0.22, 0.55, f, peak * 0.85, 'sine'));
          break;
        }
        case 'beep':
        default:
          tone(t0, 0.8, 880, peak, 'sine');
          break;
      }
    } catch (_) {
      // Audio not available; silent fallback.
    }
  }

  function tone(startAt, duration, freq, peak, type) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.05);
  }

  let notifyAsked = false;
  function requestNotifyPermission() {
    if (notifyAsked) return;
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default') {
      notifyAsked = true;
      Notification.requestPermission();
    }
  }

  function channelAccent(ch) {
    const hue = (ch * 47) % 360;
    return `hsl(${hue} 80% 62%)`;
  }

  function updateStatusStrip() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    $('#local-time').text(`${hh}:${mm}:${ss}`);

    const t = Date.now();
    const active = state.filter(x => x.endAt - t > 0).length;
    $('#active-count').text(String(active).padStart(2, '0'));
  }

  function formatMMSS(ms) {
    const total = Math.ceil(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return [];
      return data.filter(x => x && typeof x.channel === 'number' && typeof x.endAt === 'number');
    } catch (_) {
      return [];
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function cryptoId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }
});
