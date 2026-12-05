/**
 * Every piece of text the app shows, in every language it speaks.
 *
 * English is the reference: its shape is the type the other languages must
 * match, so a missing or misspelled entry is a compile error. To add a
 * language, copy one dictionary, translate it, and list it in LANGS and DICTS.
 */

const en = {
  // ----- Stage -----
  canvasLabel: 'A galaxy with one star for every number in the draw',
  historyLabel: 'Winners so far',
  /** May contain <kbd>. */
  stageHint: 'Press <kbd>Space</kbd> to show all results',
  fullscreen: 'Full screen',
  leaveFullscreen: 'Leave full screen',
  cancelled: 'Cancelled',
  notDrawnYet: 'Not drawn yet',
  caption: (name: string, i: number, n: number) => `${name}, ${i} of ${n}`,
  boardNote: (count: number, total: number) => `${count} of ${total} drawn so far`,
  showLarge: (name: string) => `Show ${name} winners large`,

  // ----- Keys -----
  keySpace: 'Space',
  keyDel: 'Del',

  // ----- Panel: fixed text -----
  language: 'Language',
  tabsLabel: 'Host panel',
  tabSetup: 'Setup',
  tabResults: 'Results and history',
  numbers: 'Numbers',
  from: 'From',
  to: 'To',
  repeats: 'A number can win more than one prize',
  prizes: 'Prizes',
  addPrize: 'Add a prize',
  name: 'Name',
  winnersField: 'Winners',
  paceLabel: 'After the first winner',
  paceFull: 'Full show',
  paceQuick: 'On Space',
  paceAuto: 'By itself',
  paceHelp: {
    full: 'Every winner gets the whole build-up.',
    quick: 'The first winner gets the whole build-up. After that, Space flies straight to the next one.',
    auto: 'The first winner gets the whole build-up. After that the camera flies on by itself, and Space pauses it.',
  },
  drawnSoFar: 'Drawn so far',
  chipHelp:
    'Click a number to cancel it, for example when nobody claims it. The prize can then be drawn again, and the cancelled number stays out of later draws.',
  removePrize: 'Remove this prize',
  results: 'Results',
  exportCsv: 'Export CSV',
  clearResults: 'Clear results',
  history: 'History',
  historyHelp:
    'A copy of everything is kept here before results are cleared, before a full reset, and before going back to an earlier copy.',
  fullReset: 'Full reset',
  resetHelp: 'Removes every prize, result and setting. A copy is saved under History first.',
  resetHold: 'Hold for a full reset',
  resetAsk: 'Reset everything?',
  resetKeep: 'Keep everything',
  resetGo: 'Reset everything',
  cancelThisWinner: 'Cancel this winner',
  /** May contain <kbd> and <br>. */
  foot:
    'Shows while the mouse is in this corner. <kbd>Space</kbd> hides it, <kbd>H</kbd> keeps it hidden, <kbd>Esc</kbd> returns to the stars.<br /><kbd>W</kbd> winners list, <kbd>N</kbd> star numbers, <kbd>B</kbd> big board.',

  // ----- Panel: text that depends on the state -----
  countAll: (n: number) => `${fmt(n)} ${n === 1 ? 'number' : 'numbers'}`,
  countLeft: (free: number, total: number) => `${fmt(free)} of ${fmt(total)} numbers left`,
  range: (min: number, max: number) => `${min} to ${max}`,
  prizeShort: (need: number, free: number) =>
    `These prizes still need ${fmt(need)} ${need === 1 ? 'winner' : 'winners'}, but only ${fmt(free)} ${free === 1 ? 'number' : 'numbers'} can still be drawn.`,
  /** `saved` is false when this browser window refuses to store anything. */
  resultsNone: (saved: boolean) =>
    'Nothing has been drawn yet. ' +
    (saved ? 'Results are saved in this browser as they are drawn.' : 'This browser window cannot save results.'),
  resultsSome: (won: number, cancelled: number, saved: boolean) =>
    `${fmt(won)} ${won === 1 ? 'winner' : 'winners'} so far${cancelled ? `, ${fmt(cancelled)} cancelled` : ''}. ` +
    (saved ? 'Saved in this browser.' : 'Not saved: this browser window cannot store them.'),

  // The main button
  hideWinners: 'Hide winners',
  addPrizeFirst: 'Add a prize first',
  showWinners: (name: string) => `Show ${name} winners`,
  draw: (name: string) => `Draw ${name}`,
  drawNth: (name: string, i: number, n: number) => `Draw ${name} (${i} of ${n})`,
  showAllResults: 'Show all results',
  backToStars: 'Back to the stars',
  resume: 'Resume',
  pause: 'Pause',
  nextWinner: 'Next winner',
  drawing: 'Drawing…',

  // Prizes
  rename: 'Rename',
  renameNamed: (name: string) => `Rename ${name}`,
  newNameFor: (name: string) => `New name for ${name}`,
  cancelN: (n: number) => `Cancel ${n}?`,
  putBackN: (n: number) => `Put ${n} back?`,
  cancelWinnerTitle: 'Cancel this winner',
  cancelledChipTitle: 'Cancelled. Click to let it take part in draws again.',
  removeLose: (n: number) => `Remove it and lose ${fmt(n)} ${n === 1 ? 'result' : 'results'}?`,
  clearAsk: (n: number) => `Clear ${fmt(n)} ${n === 1 ? 'result' : 'results'}?`,

  // History
  savedCount: (n: number) => `${n} saved`,
  nothingSaved: 'Nothing saved yet.',
  goBack: 'Go back',
  goBackAsk: 'Go back?',
  remove: 'Delete',
  removeAsk: 'Delete?',
  reasons: {
    reset: 'Before a full reset',
    clear: 'Before clearing results',
    back: 'Before going back to an earlier copy',
  },
  snapshotLine: (reason: string, prizes: number, winners: number, min: number, max: number) =>
    `${reason}. ${prizes} ${prizes === 1 ? 'prize' : 'prizes'}, ${fmt(winners)} ${winners === 1 ? 'winner' : 'winners'}, numbers ${min} to ${max}.`,

  // Range errors
  errWhole: 'Enter a whole number in both boxes.',
  errOrder: '“To” has to be larger than “From”.',
  errTooMany: (max: number, count: number) =>
    `One sky holds up to ${fmt(max)} numbers. This range has ${fmt(count)}.`,

  // ----- Messages -----
  noNumbersLeft: (name: string) =>
    `No numbers are left for ${name}. Widen the range, or let a number win more than one prize.`,
  addPrizeToStart: 'Add a prize to start drawing.',
  noWinnersYet: (name: string) => `${name} has no winners yet.`,
  pressAgainCancel: (n: number) => `Press again to cancel ${n}.`,
  resultsCleared: 'Results cleared. A copy is saved under History.',
  keepHolding: 'Keep the button held down until the bar fills.',
  /** `kept` says whether a copy of what was there went to History. */
  everythingReset: (kept: boolean) =>
    'Everything is reset.' + (kept ? ' What was here before is saved under History.' : ''),
  backToCopy: (when: string, kept: boolean) =>
    `Back to the copy from ${when}.` + (kept ? ' What was here before is saved under History.' : ''),
  fullscreenBlocked: 'This browser blocked full screen.',
  notSaved:
    'This browser window cannot save results, for example in private mode. Export them before closing the page.',
  graphicsLost: 'The graphics stopped for a moment. Bringing them back…',
  graphicsBack: 'The graphics are back.',
  graphicsGone: (saved: boolean) =>
    'The graphics did not come back. Reload the page.' + (saved ? ' The results so far are saved.' : ''),
  slowMachine:
    'This computer is struggling to draw the stage smoothly, so the picture has been simplified. Closing other apps or using a smaller window may help.',

  // ----- When the app cannot start -----
  failTitle: 'Star Draw cannot start in this browser',
  failGraphics: 'The stage is drawn with WebGL2 graphics, and this browser could not start them.',
  failTips:
    'Try a current version of Chrome, Edge, Firefox or Safari. If the browser is already current, turn on hardware acceleration in its settings, or use another computer.',
  failCrashTitle: 'Star Draw could not start',
  failCrash: 'Something went wrong while starting. Reloading the page usually fixes it.',
  reload: 'Reload',
  winnersListOn: 'The winners list is on.',
  winnersListOff: 'The winners list is off. Press W to bring it back.',
  panelStaysHidden: 'The panel now stays hidden. Press H to allow it again.',
  panelShowsAgain: 'The panel shows again when the mouse is over the top left corner.',

  // ----- Text that ends up in saved data -----
  /** Names offered for new prizes, in order. A prize still carrying one follows the language when it changes. */
  defaultNames: ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'].map(
    (o) => `${o} prize`,
  ),
  prizeN: (n: number) => `Prize ${n}`,
  fallbackName: 'Prize',
  earlierDraws: 'Earlier draws',
  csvHeaders: ['Prize', 'Order', 'Number', 'Status', 'Drawn at'],
  csvWon: 'Won',
  csvCancelled: 'Cancelled',
};

export type Dict = typeof en;

const zh: Dict = {
  canvasLabel: '一片星空，每颗星代表一个参与抽奖的号码',
  historyLabel: '中奖名单',
  stageHint: '按 <kbd>空格</kbd> 查看全部结果',
  fullscreen: '全屏',
  leaveFullscreen: '退出全屏',
  cancelled: '已作废',
  notDrawnYet: '尚未抽取',
  caption: (name, i, n) => `${name} · 第 ${i} 位，共 ${n} 位`,
  boardNote: (count, total) => `已抽出 ${count} 位，共 ${total} 位`,
  showLarge: (name) => `放大显示${name}的中奖号码`,

  keySpace: '空格',
  keyDel: 'Del',

  language: '语言',
  tabsLabel: '主持人面板',
  tabSetup: '设置',
  tabResults: '结果与历史',
  numbers: '号码',
  from: '起始号码',
  to: '结束号码',
  repeats: '允许同一号码中多个奖项',
  prizes: '奖项',
  addPrize: '添加奖项',
  name: '名称',
  winnersField: '名额',
  paceLabel: '抽出第一位之后',
  paceFull: '完整动画',
  paceQuick: '按空格继续',
  paceAuto: '自动继续',
  paceHelp: {
    full: '每位中奖者都播放完整的抽奖动画。',
    quick: '第一位播放完整的抽奖动画，之后每按一次空格，镜头直接飞向下一位。',
    auto: '第一位播放完整的抽奖动画，之后镜头自动飞向下一位，按空格可暂停。',
  },
  drawnSoFar: '已抽出',
  chipHelp: '点击号码可将其作废（例如无人领奖时）。作废后该名额可重新抽取，被作废的号码不再参与之后的抽奖。',
  removePrize: '删除此奖项',
  results: '抽奖结果',
  exportCsv: '导出 CSV',
  clearResults: '清空结果',
  history: '历史记录',
  historyHelp: '清空结果、完全重置或恢复旧备份之前，都会在这里自动保存一份完整备份。',
  fullReset: '完全重置',
  resetHelp: '删除所有奖项、结果和设置。重置前会先在历史记录中保存一份备份。',
  resetHold: '长按进行完全重置',
  resetAsk: '确定要全部重置吗？',
  resetKeep: '全部保留',
  resetGo: '全部重置',
  cancelThisWinner: '作废此号码',
  foot: '鼠标移到此角落时显示本面板。<kbd>空格</kbd> 隐藏，<kbd>H</kbd> 保持隐藏，<kbd>Esc</kbd> 返回星空。<br /><kbd>W</kbd> 中奖名单，<kbd>N</kbd> 星星号码，<kbd>B</kbd> 大屏展示。',

  countAll: (n) => `${fmt(n)} 个号码`,
  countLeft: (free, total) => `还剩 ${fmt(free)} 个号码（共 ${fmt(total)} 个）`,
  range: (min, max) => `${min} 至 ${max}`,
  prizeShort: (need, free) => `这些奖项还需要 ${fmt(need)} 位中奖者，但只剩 ${fmt(free)} 个号码可抽。`,
  resultsNone: (saved) =>
    '还没有抽奖结果。' + (saved ? '抽出的结果会即时保存在本浏览器中。' : '注意：此浏览器窗口无法保存结果。'),
  resultsSome: (won, cancelled, saved) =>
    `目前共 ${fmt(won)} 位中奖者${cancelled ? `，${fmt(cancelled)} 个号码已作废` : ''}。` +
    (saved ? '已保存在本浏览器中。' : '未保存：此浏览器窗口无法存储结果。'),

  hideWinners: '收起榜单',
  addPrizeFirst: '请先添加奖项',
  showWinners: (name) => `查看${name}中奖号码`,
  draw: (name) => `抽取${name}`,
  drawNth: (name, i, n) => `抽取${name}（第 ${i} 位，共 ${n} 位）`,
  showAllResults: '查看全部结果',
  backToStars: '返回星空',
  resume: '继续',
  pause: '暂停',
  nextWinner: '下一位',
  drawing: '抽奖中…',

  rename: '重命名',
  renameNamed: (name) => `重命名${name}`,
  newNameFor: (name) => `${name}的新名称`,
  cancelN: (n) => `作废 ${n}？`,
  putBackN: (n) => `恢复 ${n}？`,
  cancelWinnerTitle: '作废此号码',
  cancelledChipTitle: '已作废。点击可让该号码重新参与抽奖。',
  removeLose: (n) => `删除奖项并丢弃 ${fmt(n)} 条结果？`,
  clearAsk: (n) => `清空 ${fmt(n)} 条结果？`,

  savedCount: (n) => `${n} 份备份`,
  nothingSaved: '暂无备份。',
  goBack: '恢复',
  goBackAsk: '确定恢复？',
  remove: '删除',
  removeAsk: '确定删除？',
  reasons: {
    reset: '完全重置前',
    clear: '清空结果前',
    back: '恢复旧备份前',
  },
  snapshotLine: (reason, prizes, winners, min, max) =>
    `${reason}。${prizes} 个奖项，${fmt(winners)} 位中奖者，号码 ${min} 至 ${max}。`,

  errWhole: '起始号码和结束号码都必须是整数。',
  errOrder: '结束号码必须大于起始号码。',
  errTooMany: (max, count) => `一片星空最多容纳 ${fmt(max)} 个号码，当前范围共 ${fmt(count)} 个。`,

  noNumbersLeft: (name) => `${name}已没有可抽的号码。请扩大号码范围，或允许同一号码中多个奖项。`,
  addPrizeToStart: '请先添加奖项，再开始抽奖。',
  noWinnersYet: (name) => `${name}还没有中奖者。`,
  pressAgainCancel: (n) => `再按一次即可作废 ${n}。`,
  resultsCleared: '结果已清空，并已在历史记录中保存备份。',
  keepHolding: '请按住按钮，直到进度条填满。',
  everythingReset: (kept) => '已全部重置。' + (kept ? '此前的内容已保存到历史记录。' : ''),
  backToCopy: (when, kept) => `已恢复到 ${when} 的备份。` + (kept ? '此前的内容已保存到历史记录。' : ''),
  fullscreenBlocked: '浏览器阻止了全屏显示。',
  notSaved: '此浏览器窗口无法保存结果（例如处于无痕模式）。关闭页面前请先导出结果。',
  graphicsLost: '画面暂时中断，正在恢复…',
  graphicsBack: '画面已恢复。',
  graphicsGone: (saved) => '画面未能恢复，请重新加载页面。' + (saved ? '已抽出的结果不会丢失。' : ''),
  slowMachine: '这台电脑运行舞台画面比较吃力，已自动降低画质。关闭其他应用或缩小窗口可能会有帮助。',

  failTitle: 'Star Draw 无法在此浏览器中启动',
  failGraphics: '舞台画面需要 WebGL2 图形功能，但此浏览器无法启用。',
  failTips: '请使用新版 Chrome、Edge、Firefox 或 Safari。如果浏览器已是最新版本，请在浏览器设置中开启硬件加速，或换一台电脑再试。',
  failCrashTitle: 'Star Draw 未能启动',
  failCrash: '启动时出了点问题，重新加载页面通常可以解决。',
  reload: '重新加载',
  winnersListOn: '已显示中奖名单。',
  winnersListOff: '已隐藏中奖名单。按 W 可重新显示。',
  panelStaysHidden: '面板将保持隐藏。再按 H 可恢复。',
  panelShowsAgain: '鼠标移到左上角时，面板会重新显示。',

  defaultNames: ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'].map((o) => `${o}等奖`),
  prizeN: (n) => `奖项 ${n}`,
  fallbackName: '奖项',
  earlierDraws: '此前的抽奖结果',
  csvHeaders: ['奖项', '顺序', '号码', '状态', '抽取时间'],
  csvWon: '中奖',
  csvCancelled: '已作废',
};

/** Spanish plural: "1 ganador", "2 ganadores". */
const s = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;

/*
 * Spanish is written to read naturally on both sides of the Atlantic:
 * "presiona" and "cursor" rather than the regional "pulsa" and "ratón" / "mouse".
 */
const es: Dict = {
  canvasLabel: 'Una galaxia con una estrella por cada número del sorteo',
  historyLabel: 'Ganadores hasta ahora',
  stageHint: 'Presiona <kbd>Espacio</kbd> para ver todos los resultados',
  fullscreen: 'Pantalla completa',
  leaveFullscreen: 'Salir de pantalla completa',
  cancelled: 'Anulado',
  notDrawnYet: 'Aún sin sortear',
  caption: (name, i, n) => `${name}, ${i} de ${n}`,
  boardNote: (count, total) => `${count} de ${total} sorteados hasta ahora`,
  showLarge: (name) => `Mostrar en grande los ganadores de ${name}`,

  keySpace: 'Espacio',
  keyDel: 'Supr',

  language: 'Idioma',
  tabsLabel: 'Panel del presentador',
  tabSetup: 'Configuración',
  tabResults: 'Resultados e historial',
  numbers: 'Números',
  from: 'Desde',
  to: 'Hasta',
  repeats: 'Un número puede ganar más de un premio',
  prizes: 'Premios',
  addPrize: 'Añadir premio',
  name: 'Nombre',
  winnersField: 'Ganadores',
  paceLabel: 'Después del primer ganador',
  paceFull: 'Completo',
  paceQuick: 'Con Espacio',
  paceAuto: 'Automático',
  paceHelp: {
    full: 'Cada ganador tiene la animación completa.',
    quick: 'El primer ganador tiene la animación completa. Después, Espacio pasa directamente al siguiente.',
    auto: 'El primer ganador tiene la animación completa. Después, la cámara avanza sola y Espacio la pausa.',
  },
  drawnSoFar: 'Sorteados hasta ahora',
  chipHelp:
    'Haz clic en un número para anularlo, por ejemplo si nadie lo reclama. El premio se puede volver a sortear y el número anulado queda fuera de los siguientes sorteos.',
  removePrize: 'Eliminar este premio',
  results: 'Resultados',
  exportCsv: 'Exportar CSV',
  clearResults: 'Borrar resultados',
  history: 'Historial',
  historyHelp:
    'Aquí se guarda una copia de todo antes de borrar los resultados, de restablecer todo o de restaurar una copia anterior.',
  fullReset: 'Restablecer todo',
  resetHelp: 'Elimina todos los premios, resultados y ajustes. Antes se guarda una copia en el Historial.',
  resetHold: 'Mantén presionado para restablecer todo',
  resetAsk: '¿Restablecer todo?',
  resetKeep: 'Conservar todo',
  resetGo: 'Restablecer todo',
  cancelThisWinner: 'Anular este ganador',
  foot: 'Visible con el cursor en esta esquina. <kbd>Espacio</kbd> lo oculta, <kbd>H</kbd> lo mantiene oculto, <kbd>Esc</kbd> vuelve a las estrellas.<br /><kbd>W</kbd> ganadores, <kbd>N</kbd> números, <kbd>B</kbd> tablero.',

  countAll: (n) => s(n, 'número', 'números'),
  countLeft: (free, total) => `Quedan ${fmt(free)} de ${fmt(total)} números`,
  range: (min, max) => `${min} a ${max}`,
  prizeShort: (need, free) =>
    `Estos premios aún necesitan ${s(need, 'ganador', 'ganadores')}, pero solo ${free === 1 ? 'queda' : 'quedan'} ${s(free, 'número', 'números')} por sortear.`,
  resultsNone: (saved) =>
    'Aún no se ha sorteado nada. ' +
    (saved
      ? 'Los resultados se guardan en este navegador a medida que se sortean.'
      : 'Esta ventana del navegador no puede guardar los resultados.'),
  resultsSome: (won, cancelled, saved) =>
    `${s(won, 'ganador', 'ganadores')} hasta ahora${cancelled ? `, ${s(cancelled, 'anulado', 'anulados')}` : ''}. ` +
    (saved ? 'Guardados en este navegador.' : 'Sin guardar: esta ventana del navegador no puede almacenarlos.'),

  hideWinners: 'Ocultar ganadores',
  addPrizeFirst: 'Primero añade un premio',
  showWinners: (name) => `Ver ganadores de ${name}`,
  draw: (name) => `Sortear ${name}`,
  // Kept short: the button has to fit the prize name as well.
  drawNth: (name, i, n) => `Sortear ${name} (${i}/${n})`,
  showAllResults: 'Ver todos los resultados',
  backToStars: 'Volver a las estrellas',
  resume: 'Reanudar',
  pause: 'Pausar',
  nextWinner: 'Siguiente ganador',
  drawing: 'Sorteando…',

  rename: 'Cambiar nombre',
  renameNamed: (name) => `Cambiar el nombre de ${name}`,
  newNameFor: (name) => `Nuevo nombre para ${name}`,
  cancelN: (n) => `¿Anular el ${n}?`,
  putBackN: (n) => `¿Restaurar el ${n}?`,
  cancelWinnerTitle: 'Anular este ganador',
  cancelledChipTitle: 'Anulado. Haz clic para que vuelva a participar en los sorteos.',
  removeLose: (n) => `¿Eliminarlo y perder ${s(n, 'resultado', 'resultados')}?`,
  clearAsk: (n) => `¿Borrar ${s(n, 'resultado', 'resultados')}?`,

  savedCount: (n) => (n === 1 ? '1 copia' : `${n} copias`),
  nothingSaved: 'Aún no hay nada guardado.',
  goBack: 'Restaurar',
  goBackAsk: '¿Restaurar?',
  remove: 'Eliminar',
  removeAsk: '¿Eliminar?',
  reasons: {
    reset: 'Antes de restablecer todo',
    clear: 'Antes de borrar los resultados',
    back: 'Antes de restaurar una copia anterior',
  },
  snapshotLine: (reason, prizes, winners, min, max) =>
    `${reason}. ${s(prizes, 'premio', 'premios')}, ${s(winners, 'ganador', 'ganadores')}, números del ${min} al ${max}.`,

  errWhole: 'Escribe un número entero en ambas casillas.',
  errOrder: '«Hasta» debe ser mayor que «Desde».',
  errTooMany: (max, count) => `Un cielo admite hasta ${fmt(max)} números. Este rango tiene ${fmt(count)}.`,

  noNumbersLeft: (name) =>
    `No quedan números para ${name}. Amplía el rango o permite que un número gane más de un premio.`,
  addPrizeToStart: 'Añade un premio para empezar el sorteo.',
  noWinnersYet: (name) => `${name} aún no tiene ganadores.`,
  pressAgainCancel: (n) => `Presiona otra vez para anular el ${n}.`,
  resultsCleared: 'Resultados borrados. Se ha guardado una copia en el Historial.',
  keepHolding: 'Mantén presionado el botón hasta que se llene la barra.',
  everythingReset: (kept) =>
    'Se ha restablecido todo.' + (kept ? ' Lo que había antes se ha guardado en el Historial.' : ''),
  backToCopy: (when, kept) =>
    `Se ha restaurado la copia del ${when}.` + (kept ? ' Lo que había antes se ha guardado en el Historial.' : ''),
  fullscreenBlocked: 'El navegador ha bloqueado la pantalla completa.',
  notSaved:
    'Esta ventana del navegador no puede guardar los resultados, por ejemplo en modo privado. Expórtalos antes de cerrar la página.',
  graphicsLost: 'Los gráficos se han detenido un momento. Recuperándolos…',
  graphicsBack: 'Los gráficos han vuelto.',
  graphicsGone: (saved) =>
    'Los gráficos no han vuelto. Recarga la página.' + (saved ? ' Los resultados ya sorteados están guardados.' : ''),
  slowMachine:
    'A este equipo le cuesta dibujar el escenario con fluidez, así que se ha simplificado la imagen. Cerrar otras aplicaciones o reducir la ventana puede ayudar.',

  failTitle: 'Star Draw no puede iniciarse en este navegador',
  failGraphics: 'El escenario se dibuja con gráficos WebGL2, y este navegador no ha podido iniciarlos.',
  failTips:
    'Prueba con una versión actual de Chrome, Edge, Firefox o Safari. Si el navegador ya está actualizado, activa la aceleración de hardware en sus ajustes o usa otro equipo.',
  failCrashTitle: 'Star Draw no ha podido iniciarse',
  failCrash: 'Algo ha fallado al iniciar. Recargar la página suele solucionarlo.',
  reload: 'Recargar',
  winnersListOn: 'La lista de ganadores está visible.',
  winnersListOff: 'La lista de ganadores está oculta. Presiona W para volver a mostrarla.',
  panelStaysHidden: 'El panel permanecerá oculto. Presiona H para volver a permitirlo.',
  panelShowsAgain: 'El panel vuelve a mostrarse al llevar el cursor a la esquina superior izquierda.',

  defaultNames: ['Primer', 'Segundo', 'Tercer', 'Cuarto', 'Quinto', 'Sexto', 'Séptimo', 'Octavo', 'Noveno', 'Décimo'].map(
    (o) => `${o} premio`,
  ),
  prizeN: (n) => `Premio ${n}`,
  fallbackName: 'Premio',
  earlierDraws: 'Sorteos anteriores',
  csvHeaders: ['Premio', 'Orden', 'Número', 'Estado', 'Fecha del sorteo'],
  csvWon: 'Ganador',
  csvCancelled: 'Anulado',
};

// ---------- Which language is in use ----------

export type Lang = 'en' | 'zh' | 'es';

/** In the order the language menu lists them, each under its own name. */
export const LANGS: { id: Lang; label: string; locale: string; htmlLang: string }[] = [
  { id: 'en', label: 'English', locale: 'en', htmlLang: 'en' },
  { id: 'zh', label: '简体中文', locale: 'zh-CN', htmlLang: 'zh-Hans' },
  { id: 'es', label: 'Español', locale: 'es', htmlLang: 'es' },
];

const DICTS: Record<Lang, Dict> = { en, zh, es };
const LANG_KEY = 'fancy-lottery/lang';

const isLang = (v: unknown): v is Lang => typeof v === 'string' && v in DICTS;

/** The host's own choice if there is one, otherwise the browser's language, otherwise English. */
function detect(): Lang {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (isLang(stored)) return stored;
  } catch {
    // No storage: fall through to the browser's language.
  }
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return 'en';
}

export let lang: Lang = detect();
/** The dictionary in use. Read it at the moment the text is needed, never keep a copy. */
export let L: Dict = DICTS[lang];
let locale = LANGS.find((l) => l.id === lang)!.locale;

/** A number the way this language writes it: 1,234 in English, 1.234 in Spanish. */
export function fmt(n: number): string {
  return n.toLocaleString(locale);
}

/** The built-in prize names of a language, for telling an untouched name from one the host typed. */
export const defaultNamesOf = (id: Lang): string[] => DICTS[id].defaultNames;

export function setLang(next: Lang): void {
  lang = next;
  L = DICTS[next];
  locale = LANGS.find((l) => l.id === next)!.locale;
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    // Not remembered, but it still switches.
  }
}

/**
 * Fill in the fixed text of the page. Elements say which entry they show:
 * data-i18n for plain text, data-i18n-html for the few entries with markup,
 * data-i18n-title and data-i18n-label for tooltips and screen-reader names.
 */
export function applyStatic(root: ParentNode = document): void {
  document.documentElement.lang = LANGS.find((l) => l.id === lang)!.htmlLang;
  const text = (key: string | undefined): string => {
    const value = (L as Record<string, unknown>)[key ?? ''];
    return typeof value === 'string' ? value : '';
  };
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n]')) node.textContent = text(node.dataset.i18n);
  // These entries are written in this file, never typed by a user, so their markup is safe to insert.
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n-html]')) node.innerHTML = text(node.dataset.i18nHtml);
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) node.title = text(node.dataset.i18nTitle);
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n-label]')) {
    node.setAttribute('aria-label', text(node.dataset.i18nLabel));
  }
}
