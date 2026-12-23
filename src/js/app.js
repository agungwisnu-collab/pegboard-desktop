(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const NOTE_COLORS = ["mustard", "sage", "terracotta", "cream"];
  const DRAG_THRESHOLD_PX = 6;
  const ROPE_SEGMENTS = 24;
  const STORAGE_KEY = "pegboard-desktop-fallback-v5";

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const WINDOW_ROLE = new URLSearchParams(window.location.search).get("role") || "main";
  const IS_OVERLAY = WINDOW_ROLE === "overlay";
  if (IS_OVERLAY) {
    document.documentElement.classList.add("role-overlay");
    document.body.classList.add("role-overlay");
  }

  const FALLBACK_BOARD = {
    grid: { cols: 32, rows: 18 },
    settings: { noteSize: 3.0, wbWidth: 7, wbHeight: 9, boardMargin: 24 },
    strings: [
      { id: "s1", start: { col: 10, row: 2 }, end: { col: 28, row: 3 } },
      { id: "s2", start: { col: 11, row: 10 }, end: { col: 25, row: 10 } },
    ],
    items: [
      {
        id: "wb1",
        type: "whiteboard",
        title: "To-Do List",
        tasks: [
          { id: "t1", text: "Beli kopi bubuk", done: false },
          { id: "t2", text: "Review desain pegboard", done: true },
          { id: "t3", text: "Uji WorkerW di Win11 26H2", done: false },
        ],
        slot: { col: 1, row: 1 },
        span: { w: 7, h: 9 },
      },
      {
        id: "n1",
        type: "note",
        text: "Drag pin ujung tali rami ke lubang pegboard mana saja (lurus, serong, atau vertikal)!",
        color: "mustard",
        stringId: "s1",
        t: 0.25,
        slot: { col: 14, row: 2 },
        span: { w: 1, h: 1 },
      },
      {
        id: "n2",
        type: "note",
        text: "Geser note sepanjang tali atau pindahkan ke tali lain. Makin banyak note, tali makin melendut!",
        color: "sage",
        stringId: "s1",
        t: 0.58,
        slot: { col: 20, row: 2 },
        span: { w: 1, h: 1 },
      },
    ],
  };

  let board = null;
  let cellSize = 40;
  let boardW = 1280;
  let boardH = 720;
  let boardScale = 1.0;
  let modalState = null;
  let toastTimer = null;
  let taskbarInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  const ropeStates = new Map();
  let physicsRafId = null;
  let physicsFramesLeft = 0;
  let activeDraggedNoteId = null;

  // DOM references
  const boardEl = document.getElementById("board");
  const sceneLayerEl = document.getElementById("scene-layer");
  const dropPreviewEl = document.getElementById("drop-preview");
  const statusBadgeEl = document.getElementById("status-badge");
  const toastEl = document.getElementById("toast");

  const caddyPopoverEl = document.getElementById("caddy-popover");
  const cornerBrassPillEl = document.getElementById("corner-brass-pill");
  const btnCornerTools = document.getElementById("btn-corner-tools");
  const btnCornerTrash = document.getElementById("btn-corner-trash");
  const cornerTrashBadgeEl = document.getElementById("corner-trash-badge");
  const btnAddWhiteboard = document.getElementById("btn-add-whiteboard");
  const btnAddJournal = document.getElementById("btn-add-journal");
  const btnAddCalendar = document.getElementById("btn-add-calendar");
  const btnAddPlayer = document.getElementById("btn-add-player");
  const btnAddClock = document.getElementById("btn-add-clock");
  const clockBackdropEl = document.getElementById("clock-backdrop");
  const clockFormEl = document.getElementById("clock-form");
  const clockCloseBtn = document.getElementById("clock-close");
  const clockCancelBtn = document.getElementById("clock-cancel-btn");
  const clockAlarmEnabledEl = document.getElementById("clock-alarm-enabled");
  const clockAlarmTimeEl = document.getElementById("clock-alarm-time");
  const clockAlarmLabelEl = document.getElementById("clock-alarm-label");
  const clockAlarmAddBtn = document.getElementById("clock-alarm-add-btn");
  const clockAlarmsCountEl = document.getElementById("clock-alarms-count");
  const clockAlarmsListEl = document.getElementById("clock-alarms-list");
  const clockTimerStatusEl = document.getElementById("clock-timer-status");
  const clockTimerStopBtn = document.getElementById("clock-timer-stop");
  const clockTestRingBtn = document.getElementById("clock-test-ring");
  const clockTimerPresetBtns = Array.from(document.querySelectorAll("#clock-timer-presets .chip-btn"));
  let clockModalItemId = null;

  // Floating Always-On-Top Alert Popup (via overlay)
  const floatingAlertWrapEl = document.getElementById("floating-alert-wrap");
  const floatingAlertIconEl = document.getElementById("floating-alert-icon");
  const floatingAlertTitleEl = document.getElementById("floating-alert-title");
  const floatingAlertTimeEl = document.getElementById("floating-alert-time");
  const floatingAlertDescEl = document.getElementById("floating-alert-desc");
  const floatingAlertPrimaryBtn = document.getElementById("floating-alert-primary");
  const floatingAlertStopBtn = document.getElementById("floating-alert-stop");
  const floatingAlertSnoozeBtn = document.getElementById("floating-alert-snooze");
  const floatingAlertCloseBtn = document.getElementById("floating-alert-close");
  let activeAlertState = null;

  // Living Dynamic Notch Hub (via overlay)
  const livingNotchBackdropEl = document.getElementById("living-notch-backdrop");
  const livingNotchHubEl = document.getElementById("living-notch-hub");
  const notchIdleBarEl = document.getElementById("notch-idle-bar");
  const notchIdlePrimaryEl = document.getElementById("notch-idle-primary");
  const notchIdleSepEl = document.getElementById("notch-idle-sep");
  const notchIdleSecondaryEl = document.getElementById("notch-idle-secondary");
  const notchIdleMicroDotsEl = document.getElementById("notch-idle-micro-dots");
  const notchMdotMeetEl = document.getElementById("notch-mdot-meet");
  const notchMdotHighEl = document.getElementById("notch-mdot-high");
  const notchIdleProgressEl = document.getElementById("notch-idle-progress");
  const notchIdleProgressFillEl = document.getElementById("notch-idle-progress-fill");
  const notchIdleReleaseDotEl = document.getElementById("notch-idle-release-dot");
  const notchActVaultBtn = document.getElementById("notch-act-vault");
  const notchActMailboxBtn = document.getElementById("notch-act-mailbox");
  const notchActSettingsBtn = document.getElementById("notch-act-settings");
  const notchMailboxDotEl = document.getElementById("notch-mailbox-dot");
  const notchHubCloseBtn = document.getElementById("notch-hub-close");
  const notchTabBtns = Array.from(document.querySelectorAll(".notch-tab-btn"));
  const notchTabTasksCntEl = document.getElementById("notch-tab-tasks-cnt");
  const notchPaneHomeEl = document.getElementById("notch-pane-home");
  const notchPaneTasksEl = document.getElementById("notch-pane-tasks");
  const notchPaneFocusEl = document.getElementById("notch-pane-focus");
  const notchTasksListEl = document.getElementById("notch-tasks-list");
  const notchFocusTimeEl = document.getElementById("notch-focus-time");
  const notchFocusLabelEl = document.getElementById("notch-focus-label");
  const notchFocusStopBtn = document.getElementById("notch-focus-stop");
  const notchFocusPresetBtns = Array.from(document.querySelectorAll("#notch-focus-presets .notch-preset-btn"));
  const notchFocusAlarmsEl = document.getElementById("notch-focus-alarms");
  const notchStripClockEl = document.getElementById("notch-strip-clock");
  const notchStripTimerEl = document.getElementById("notch-strip-timer");
  const notchStripTodosEl = document.getElementById("notch-strip-todos");
  const notchMusicArtEl = document.getElementById("notch-music-art");
  const notchMusicTitleEl = document.getElementById("notch-music-title");
  const notchMusicArtistEl = document.getElementById("notch-music-artist");
  const notchBtnPrev = document.getElementById("notch-btn-prev");
  const notchBtnPlay = document.getElementById("notch-btn-play");
  const notchBtnNext = document.getElementById("notch-btn-next");
  const notchTodoFormEl = document.getElementById("notch-quick-todo-form");
  const notchTodoInputEl = document.getElementById("notch-todo-input");
  const notchAgendaRowEl = document.getElementById("notch-agenda-row");
  const notchAgendaTitleEl = document.getElementById("notch-agenda-title");
  const notchAgendaSubEl = document.getElementById("notch-agenda-sub");
  const notchAgendaMeetBtn = document.getElementById("notch-agenda-meet");
  let notchMeetUrl = "";
  const btnAddDock = document.getElementById("btn-add-dock");
  const btnAddVault = document.getElementById("btn-add-vault");
  const btnCornerFeedback = document.getElementById("btn-corner-feedback");
  const feedbackReleaseDotEl = document.getElementById("feedback-release-dot");
  const mailboxBackdropEl = document.getElementById("mailbox-backdrop");
  const mailboxCloseBtn = document.getElementById("mailbox-close");
  const mailboxTabBtns = Array.from(document.querySelectorAll(".mailbox-tab-btn"));
  const mailboxSendFormEl = document.getElementById("mailbox-send-form");
  const mailboxPaneStatusEl = document.getElementById("mailbox-pane-status");
  const mailboxPaneRankEl = document.getElementById("mailbox-pane-rank");
  const mailboxEpBadgeEl = document.getElementById("mailbox-ep-badge");
  const mailboxEndpointBarEl = document.querySelector(".mailbox-endpoint-bar");
  const mailboxEndpointInputEl = document.getElementById("mailbox-endpoint-input");
  const mailboxEndpointSaveBtn = document.getElementById("mailbox-endpoint-save");
  const mailboxAuthorInputEl = document.getElementById("mailbox-author-input");
  const mailboxCategoryBtns = Array.from(document.querySelectorAll("#mailbox-category-chips .chip-btn"));
  const mailboxMessageInputEl = document.getElementById("mailbox-message-input");
  const mailboxSubmitBtn = document.getElementById("mailbox-submit-btn");
  const mailboxSendHintEl = document.getElementById("mailbox-send-hint");
  const mailboxStatusListEl = document.getElementById("mailbox-status-list");
  const mailboxRankListEl = document.getElementById("mailbox-rank-list");
  const mailboxRefreshStatusBtn = document.getElementById("mailbox-refresh-status");
  const mailboxRefreshRankBtn = document.getElementById("mailbox-refresh-rank");

  // Calendar Manual Note + Reminder Modal
  const calNoteBackdropEl = document.getElementById("cal-note-backdrop");
  const calNoteFormEl = document.getElementById("cal-note-form");
  const calNoteTitleEl = document.getElementById("cal-note-modal-title");
  const calNoteCloseBtn = document.getElementById("cal-note-close");
  const calNoteCancelBtn = document.getElementById("cal-note-cancel");
  const calNoteDeleteBtn = document.getElementById("cal-note-delete");
  const calNoteDateEl = document.getElementById("cal-note-date");
  const calNoteTextEl = document.getElementById("cal-note-text");
  const calNoteReminderEl = document.getElementById("cal-note-reminder");
  const calNoteTimeEl = document.getElementById("cal-note-time");
  let calNoteModalState = null;
  const calNoteFiredKeys = new Set();
  const btnOpenDecorGallery = document.getElementById("btn-open-decor-gallery");
  const btnAddPolaroid = document.getElementById("btn-add-polaroid");
  const polaroidBackdropEl = document.getElementById("polaroid-backdrop");
  const polaroidFormEl = document.getElementById("polaroid-form");
  const polaroidTitleEl = document.getElementById("polaroid-modal-title");
  const polaroidCloseBtn = document.getElementById("polaroid-close");
  const polaroidCancelBtn = document.getElementById("polaroid-cancel-btn");
  const polaroidDeleteBtn = document.getElementById("polaroid-delete-btn");
  const polaroidPickBtn = document.getElementById("polaroid-pick-btn");
  const polaroidFileInputEl = document.getElementById("polaroid-file-input");
  const polaroidCaptionInputEl = document.getElementById("polaroid-caption-input");
  const polaroidPreviewFrameEl = document.getElementById("polaroid-preview-frame");
  const polaroidPreviewImgEl = document.getElementById("polaroid-preview-img");
  const polaroidPreviewEmptyEl = document.getElementById("polaroid-preview-empty");
  const polaroidPreviewCaptionEl = document.getElementById("polaroid-preview-caption");
  const polaroidRatioBadgeEl = document.getElementById("polaroid-ratio-badge");
  const polaroidSizeBtns = Array.from(document.querySelectorAll("#polaroid-size-chips .chip-btn"));
  let polaroidModalState = null;
  const btnAddString = document.getElementById("btn-add-string");
  const btnAddShelf = document.getElementById("btn-add-shelf");
  const btnAddNote = document.getElementById("btn-add-note");
  const btnSettings = document.getElementById("btn-settings");
  const btnPinWallpaper = document.getElementById("btn-pin-wallpaper");

  // Google Calendar auth controls in Settings
  const googleStatusTextEl = document.getElementById("google-status-text");
  const btnGoogleConnect = document.getElementById("btn-google-connect");
  const btnGoogleSync = document.getElementById("btn-google-sync");
  const btnGoogleDisconnect = document.getElementById("btn-google-disconnect");

  // Journal Create Modal
  const journalCreateBackdropEl = document.getElementById("journal-create-backdrop");
  const journalCreateFormEl = document.getElementById("journal-create-form");
  const journalCreateCloseBtn = document.getElementById("journal-create-close");
  const journalCreateCancelBtn = document.getElementById("journal-create-cancel");
  const journalCreateNameEl = document.getElementById("journal-create-name");
  const journalCreatePwEl = document.getElementById("journal-create-password");
  const journalCreateColorBtns = Array.from(document.querySelectorAll("#journal-create-colors .swatch"));

  // Journal Lock Modal
  const journalLockBackdropEl = document.getElementById("journal-lock-backdrop");
  const journalLockFormEl = document.getElementById("journal-lock-form");
  const journalLockCloseBtn = document.getElementById("journal-lock-close");
  const journalLockCancelBtn = document.getElementById("journal-lock-cancel");
  const journalLockDescEl = document.getElementById("journal-lock-desc");
  const journalLockInputEl = document.getElementById("journal-lock-input");
  const journalLockErrorEl = document.getElementById("journal-lock-error");

  // Journal Reader Modal (2-Page Hardcover Book)
  const journalReaderBackdropEl = document.getElementById("journal-reader-backdrop");
  const bookModalEl = document.getElementById("book-modal");
  const bookFlipSheetEl = document.getElementById("book-flip-sheet");
  const flipFrontTitleEl = document.getElementById("flip-front-title");
  const flipFrontContentEl = document.getElementById("flip-front-content");
  const flipFrontNumEl = document.getElementById("flip-front-num");
  const flipBackTitleEl = document.getElementById("flip-back-title");
  const flipBackContentEl = document.getElementById("flip-back-content");
  const flipBackNumEl = document.getElementById("flip-back-num");
  const journalReaderCloseBtn = document.getElementById("journal-reader-close");
  const journalReaderLockBadgeEl = document.getElementById("journal-reader-lock-badge");
  const journalReaderTitleEl = document.getElementById("journal-reader-title");
  const journalReaderColorBtns = Array.from(document.querySelectorAll("#journal-reader-colors .swatch"));
  const journalBtnPasswordEl = document.getElementById("journal-btn-password");
  const journalBtnDeleteEl = document.getElementById("journal-btn-delete");
  const journalPwBarEl = document.getElementById("journal-pw-bar");
  const journalPwNewEl = document.getElementById("journal-pw-new");
  const journalPwSaveBtn = document.getElementById("journal-pw-save");
  const journalPwCancelBtn = document.getElementById("journal-pw-cancel");
  const journalPagesCountEl = document.getElementById("journal-pages-count");
  const journalAddPageBtn = document.getElementById("journal-add-page");
  const journalWordCountEl = document.getElementById("journal-word-count");

  const pageLeftTitleEl = document.getElementById("page-left-title");
  const pageLeftContentEl = document.getElementById("page-left-content");
  const pageLeftDelBtn = document.getElementById("page-left-del");
  const pageLeftNumEl = document.getElementById("page-left-num");
  const bookPrevBtn = document.getElementById("book-prev-btn");

  const pageRightEditorEl = document.getElementById("page-right-editor");
  const pageRightBlankEl = document.getElementById("page-right-blank");
  const pageRightAddBtn = document.getElementById("page-right-add-btn");
  const pageRightTitleEl = document.getElementById("page-right-title");
  const pageRightContentEl = document.getElementById("page-right-content");
  const pageRightDelBtn = document.getElementById("page-right-del");
  const pageRightNumEl = document.getElementById("page-right-num");
  const bookNextBtn = document.getElementById("book-next-btn");

  // Trash Bin modal elements
  const trashBackdropEl = document.getElementById("trash-backdrop");
  const trashCloseBtn = document.getElementById("trash-close");
  const trashEmptyAllBtn = document.getElementById("trash-empty-all");
  const trashCountPillEl = document.getElementById("trash-count-pill");
  const trashListEl = document.getElementById("trash-list");

  // Settings panel
  const settingsPanelEl = document.getElementById("settings-panel");
  const settingsCloseBtn = document.getElementById("settings-close");
  const gridSummaryEl = document.getElementById("grid-summary");
  const gridPresetBtns = Array.from(document.querySelectorAll("#grid-presets .chip-btn"));
  const inputColsEl = document.getElementById("input-cols");
  const inputRowsEl = document.getElementById("input-rows");

  const inputBoardMarginEl = document.getElementById("input-board-margin");
  const boardMarginValueEl = document.getElementById("board-margin-value");
  const boardMarginPresetBtns = Array.from(document.querySelectorAll("#board-margin-presets .chip-btn"));

  const wbSizeSummaryEl = document.getElementById("wb-size-summary");
  const wbSizePresetBtns = Array.from(document.querySelectorAll("#wb-size-presets .chip-btn"));
  const inputWbWEl = document.getElementById("input-wb-w");
  const inputWbHEl = document.getElementById("input-wb-h");

  const inputNoteSizeEl = document.getElementById("input-note-size");
  const noteSizeValueEl = document.getElementById("note-size-value");
  const noteSizePresetBtns = Array.from(document.querySelectorAll("#note-size-presets .chip-btn"));

  const inputJournalRandomEl = document.getElementById("input-journal-random");
  const journalRandomControlsEl = document.getElementById("journal-random-controls");
  const journalUniformControlsEl = document.getElementById("journal-uniform-controls");
  const inputJournalMinHEl = document.getElementById("input-journal-min-h");
  const journalMinHValueEl = document.getElementById("journal-min-h-value");
  const inputJournalMaxHEl = document.getElementById("input-journal-max-h");
  const journalMaxHValueEl = document.getElementById("journal-max-h-value");
  const inputJournalUniformHEl = document.getElementById("input-journal-uniform-h");
  const journalUniformHValueEl = document.getElementById("journal-uniform-h-value");
  const journalUniformPresetBtns = Array.from(document.querySelectorAll("#journal-uniform-presets .chip-btn"));

  // Modal
  const modalBackdropEl = document.getElementById("modal-backdrop");
  const modalTitleEl = document.getElementById("modal-title");
  const itemTextLabelEl = document.getElementById("item-text-label");
  const modalCloseBtn = document.getElementById("modal-close");
  const modalCancelBtn = document.getElementById("modal-cancel");
  const itemFormEl = document.getElementById("item-form");
  const itemTextEl = document.getElementById("item-text");
  const noteHeaderColorsEl = document.getElementById("note-header-colors");
  const swatchButtons = Array.from(document.querySelectorAll("#note-header-colors .swatch"));
  const noteEditorWrapEl = document.getElementById("note-editor-wrap");
  const noteToolbarEl = document.getElementById("note-toolbar");
  const noteEditorEl = document.getElementById("note-editor");
  const noteFmtButtons = Array.from(document.querySelectorAll("#note-toolbar .note-fmt-btn"));
  const taskPriorityGroupEl = document.getElementById("task-priority-group");
  const taskPriorityChips = Array.from(document.querySelectorAll("#task-priority-chips .chip-btn"));
  const taskDueGroupEl = document.getElementById("task-due-group");
  const taskDueInputEl = document.getElementById("task-due-input");
  const taskDueClearBtn = document.getElementById("task-due-clear");
  const taskSubtasksGroupEl = document.getElementById("task-subtasks-group");
  const taskSubtasksListEl = document.getElementById("task-subtasks-list");
  const taskSubtaskInputEl = document.getElementById("task-subtask-input");
  const taskSubtaskAddBtn = document.getElementById("task-subtask-add-btn");
  let modalTaskPriority = "";
  let modalTaskSubtasks = [];
  const expandedSubtaskIds = new Set();
  const modalMetaTimestampsEl = document.getElementById("modal-meta-timestamps");

  // Inline Floating Input (Tambah To-Do tanpa pop-up modal)
  const wbInlineAddBackdropEl = document.getElementById("wb-inline-add-backdrop");
  const wbInlineAddBarEl = document.getElementById("wb-inline-add-bar");
  const wbInlineAddTextEl = document.getElementById("wb-inline-add-text");
  const wbInlinePrioBtn = document.getElementById("wb-inline-prio-btn");
  const wbInlineDueToggleEl = document.getElementById("wb-inline-due-toggle");
  const wbInlineDueWrapEl = document.getElementById("wb-inline-due-wrap");
  const wbInlineAddDueEl = document.getElementById("wb-inline-add-due");
  const wbInlineDueClearEl = document.getElementById("wb-inline-due-clear");
  let wbInlineAddBoardId = null;
  let wbInlineAddPriority = "";

  // Theme Picker di Settings
  const THEME_LABELS = {
    retro: "Warm Retro",
    pastel: "Pastel Kawaii",
    zen: "Zen Hinoki",
    clay: "3D Clay",
    sketch: "Sketchbook",
    midnight: "Midnight Dark",
  };
  const themeNameValueEl = document.getElementById("theme-name-value");
  const themeCardBtns = Array.from(document.querySelectorAll("#theme-picker-grid .theme-card"));
  const settingsTabBtns = Array.from(document.querySelectorAll(".settings-tab-btn"));
  const settingsTabSizeEl = document.getElementById("settings-tab-size");
  const settingsTabThemeEl = document.getElementById("settings-tab-theme");
  const settingsTabNotchEl = document.getElementById("settings-tab-notch");
  const settingsTabUpdateEl = document.getElementById("settings-tab-update");
  const settingsUpdateDotEl = document.getElementById("settings-update-dot");
  const updateCurVerEl = document.getElementById("update-cur-ver");
  const updateStatusPillEl = document.getElementById("update-status-pill");
  const updateStatusDescEl = document.getElementById("update-status-desc");
  const updateNotesBoxEl = document.getElementById("update-notes-box");
  const updateNewVerEl = document.getElementById("update-new-ver");
  const updateNotesBodyEl = document.getElementById("update-notes-body");
  const updateProgressWrapEl = document.getElementById("update-progress-wrap");
  const updateProgressLabelEl = document.getElementById("update-progress-label");
  const updateProgressPctEl = document.getElementById("update-progress-pct");
  const updateProgressFillEl = document.getElementById("update-progress-fill");
  const btnCheckUpdate = document.getElementById("btn-check-update");
  const btnInstallUpdate = document.getElementById("btn-install-update");
  const btnOpenQuickGuide = document.getElementById("btn-open-quick-guide");
  const btnSpawnGuideBook = document.getElementById("btn-spawn-guide-book");
  const guideBackdropEl = document.getElementById("guide-backdrop");
  const guideCloseBtn = document.getElementById("guide-close");
  const guideDoneBtn = document.getElementById("guide-done-btn");
  const guideSpawnBookBtn = document.getElementById("guide-spawn-book-btn");
  const inputAutostartEl = document.getElementById("input-autostart");
  const notchVisBtns = Array.from(document.querySelectorAll("#notch-visibility-picker .chip-btn"));
  const notchIdleModeBtns = Array.from(document.querySelectorAll("#notch-idle-mode-picker .chip-btn"));
  const notchIdleModeRowEl = document.getElementById("notch-idle-mode-row");
  const notchThemeModeBtns = Array.from(document.querySelectorAll("#notch-theme-mode-picker .chip-btn"));
  const notchThemeModeRowEl = document.getElementById("notch-theme-mode-row");
  const alertStyleBtns = Array.from(document.querySelectorAll("#alert-style-picker .alert-style-btn"));
  const btnTestAlertStyle = document.getElementById("btn-test-alert-style");

  // App Dock Shortcut Modal
  const dockScBackdropEl = document.getElementById("dock-shortcut-backdrop");
  const dockScFormEl = document.getElementById("dock-sc-form");
  const dockScTitleEl = document.getElementById("dock-sc-title");
  const dockScCloseBtn = document.getElementById("dock-sc-close");
  const dockScCancelBtn = document.getElementById("dock-sc-cancel");
  const dockScDeleteBtn = document.getElementById("dock-sc-delete");
  const dockScLabelEl = document.getElementById("dock-sc-label");
  const dockScTargetEl = document.getElementById("dock-sc-target");
  const dockScIconEl = document.getElementById("dock-sc-icon");
  const dockIconGridEl = document.getElementById("dock-icon-grid");
  const dockScSearchEl = document.getElementById("dock-sc-search");
  const dockScResultsEl = document.getElementById("dock-sc-results");
  const dockScAppIconPreviewEl = document.getElementById("dock-sc-appicon-preview");
  const dockScAppIconImgEl = document.getElementById("dock-sc-appicon-img");
  const dockScAppIconClearBtn = document.getElementById("dock-sc-appicon-clear");
  const dockScColorBtns = Array.from(document.querySelectorAll("#dock-sc-colors .swatch"));

  // Mini Password Vault Modal
  const vaultBackdropEl = document.getElementById("vault-backdrop");
  const vaultCloseBtn = document.getElementById("vault-close");
  const vaultBtnAddEl = document.getElementById("vault-btn-add");
  const vaultBtnLockEl = document.getElementById("vault-btn-lock");
  const vaultAuthFormEl = document.getElementById("vault-auth-form");
  const vaultAuthDescEl = document.getElementById("vault-auth-desc");
  const vaultMasterInputEl = document.getElementById("vault-master-input");
  const vaultAuthErrorEl = document.getElementById("vault-auth-error");
  const vaultAuthSubmitBtn = document.getElementById("vault-auth-submit");
  const vaultMainViewEl = document.getElementById("vault-main-view");
  const vaultSearchInputEl = document.getElementById("vault-search-input");
  const vaultEntryFormEl = document.getElementById("vault-entry-form");
  const vaultEntryServiceEl = document.getElementById("vault-entry-service");
  const vaultEntryUserEl = document.getElementById("vault-entry-user");
  const vaultEntryPassEl = document.getElementById("vault-entry-pass");
  const vaultEntryCancelBtn = document.getElementById("vault-entry-cancel");
  const vaultListEl = document.getElementById("vault-list");

  // Decor Gallery Modal
  const decorGalleryBackdropEl = document.getElementById("decor-gallery-backdrop");
  const decorGalleryCloseBtn = document.getElementById("decor-gallery-close");
  const decorGridPlantsEl = document.getElementById("decor-grid-plants");
  const decorGridOrnamentsEl = document.getElementById("decor-grid-ornaments");

  function hasTauri() {
    return Boolean(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);
  }

  function ensureBoardDefaults(data) {
    if (!data || typeof data !== "object") return structuredClone(FALLBACK_BOARD);
    if (!data.grid) data.grid = { cols: 32, rows: 18 };
    if (!data.settings) data.settings = {};
    if (typeof data.settings.noteSize !== "number" || Number.isNaN(data.settings.noteSize)) {
      data.settings.noteSize = 3.0;
    }
    if (typeof data.settings.wbWidth !== "number" || Number.isNaN(data.settings.wbWidth)) {
      data.settings.wbWidth = 7;
    }
    if (typeof data.settings.wbHeight !== "number" || Number.isNaN(data.settings.wbHeight)) {
      data.settings.wbHeight = 9;
    }
    if (typeof data.settings.boardMargin !== "number" || Number.isNaN(data.settings.boardMargin)) {
      data.settings.boardMargin = 24;
    }
    if (typeof data.settings.journalRandomHeight !== "boolean") {
      data.settings.journalRandomHeight = true;
    }
    if (typeof data.settings.journalMinHeight !== "number" || Number.isNaN(data.settings.journalMinHeight)) {
      data.settings.journalMinHeight = 46;
    }
    if (typeof data.settings.journalMaxHeight !== "number" || Number.isNaN(data.settings.journalMaxHeight)) {
      data.settings.journalMaxHeight = 88;
    }
    if (typeof data.settings.journalUniformHeight !== "number" || Number.isNaN(data.settings.journalUniformHeight)) {
      data.settings.journalUniformHeight = 68;
    }
    if (!Array.isArray(data.strings)) data.strings = [];
    if (!Array.isArray(data.items)) data.items = [];
    if (!Array.isArray(data.trash)) data.trash = [];
    return data;
  }

  async function loadBoardData() {
    if (hasTauri()) {
      const data = await window.__TAURI__.core.invoke("load_board");
      return ensureBoardDefaults(data);
    }
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      try {
        return ensureBoardDefaults(JSON.parse(cached));
      } catch (_) {
        // ignore invalid cache
      }
    }
    return structuredClone(FALLBACK_BOARD);
  }

  async function saveBoardData() {
    setStatus("Menyimpan...");
    try {
      if (hasTauri()) {
        await window.__TAURI__.core.invoke("save_board", { board, source: WINDOW_ROLE });
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(board));
      }
      setStatus("Tersimpan");
    } catch (err) {
      console.error("save_board gagal:", err);
      setStatus("Gagal simpan");
      showToast("Gagal menyimpan board.json");
    }
  }

  function setStatus(text) {
    statusBadgeEl.textContent = text;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("visible");
    }, 2200);
  }

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  const ALLOWED_NOTE_TAGS = new Set([
    "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL",
    "UL", "OL", "LI", "BR", "DIV", "P",
  ]);

  function sanitizeNoteHtml(raw) {
    if (!raw || typeof raw !== "string") return "";
    // Plain text legacy notes (tanpa tag HTML) tetap aman dengan escaping
    const hasHtmlTag = /<[a-z][\s\S]*>/i.test(raw);
    if (!hasHtmlTag) {
      const div = document.createElement("div");
      div.textContent = raw;
      return div.innerHTML.replace(/\n/g, "<br>");
    }
    const tpl = document.createElement("template");
    tpl.innerHTML = raw;
    const cleanNode = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        return document.createTextNode(node.textContent || "");
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return document.createTextNode("");
      }
      const tag = node.tagName.toUpperCase();
      if (tag === "SCRIPT" || tag === "STYLE") {
        return document.createTextNode("");
      }
      if (ALLOWED_NOTE_TAGS.has(tag)) {
        const el = document.createElement(tag.toLowerCase());
        for (const child of Array.from(node.childNodes)) {
          el.appendChild(cleanNode(child));
        }
        return el;
      }
      const frag = document.createDocumentFragment();
      for (const child of Array.from(node.childNodes)) {
        frag.appendChild(cleanNode(child));
      }
      return frag;
    };
    const wrap = document.createElement("div");
    for (const child of Array.from(tpl.content.childNodes)) {
      wrap.appendChild(cleanNode(child));
    }
    return wrap.innerHTML;
  }

  function htmlToPlainText(raw) {
    if (!raw || typeof raw !== "string") return "";
    const div = document.createElement("div");
    div.innerHTML = sanitizeNoteHtml(raw);
    return (div.textContent || "").replace(/\u00a0/g, " ").trim();
  }

  const SHORT_MONTHS_ID = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
    "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
  ];

  function formatShortTimestamp(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const dd = d.getDate();
    const mon = SHORT_MONTHS_ID[d.getMonth()];
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${dd} ${mon} ${hh}:${mm}`;
  }

  function getTaskDueInfo(dueAt) {
    if (!dueAt) return null;
    const d = new Date(dueAt);
    if (Number.isNaN(d.getTime())) return null;
    const now = new Date();
    const diffMs = d.getTime() - now.getTime();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const timeStr = `${hh}:${mm}`;

    const todayStr = toYmd(now);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = toYmd(tomorrow);
    const dueStr = toYmd(d);

    let dateLabel;
    if (dueStr === todayStr) {
      dateLabel = timeStr;
    } else if (dueStr === tomorrowStr) {
      dateLabel = `Besok ${timeStr}`;
    } else {
      dateLabel = `${d.getDate()} ${SHORT_MONTHS_ID[d.getMonth()]} ${timeStr}`;
    }

    if (diffMs < 0) {
      return {
        urgency: "overdue",
        label: dateLabel,
        tooltip: `Terlewat: ${dateLabel}`,
      };
    }
    if (diffMs <= 24 * 60 * 60 * 1000) {
      return {
        urgency: "soon",
        label: dateLabel,
        tooltip: `Mendekati: ${dateLabel}`,
      };
    }
    return {
      urgency: "upcoming",
      label: dateLabel,
      tooltip: `Reminder: ${dateLabel}`,
    };
  }

  function renderTaskDueBadgeHtml(dueInfo) {
    const clockSvg =
      '<svg class="wb-due-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    return `${clockSvg}<span>${escapeHtml(dueInfo.label || "")}</span>`;
  }

  function applyTaskDueClasses(row, task) {
    row.classList.remove("has-due", "is-overdue", "is-due-soon", "is-due-upcoming");
    const dueInfo = getTaskDueInfo(task.dueAt);
    const existingDueEl = row.querySelector(".wb-task-due");
    if (!dueInfo) {
      if (existingDueEl) existingDueEl.remove();
      return;
    }
    row.classList.add("has-due");
    if (dueInfo.urgency === "overdue") row.classList.add("is-overdue");
    else if (dueInfo.urgency === "soon") row.classList.add("is-due-soon");
    else row.classList.add("is-due-upcoming");
    if (existingDueEl) {
      existingDueEl.innerHTML = renderTaskDueBadgeHtml(dueInfo);
      if (dueInfo.tooltip) existingDueEl.title = dueInfo.tooltip;
    }
  }

  function refreshWhiteboardTaskUrgencies() {
    if (IS_OVERLAY || !board) return;
    for (const item of board.items) {
      if (item.type !== "whiteboard" || !Array.isArray(item.tasks)) continue;
      const wbEl = sceneLayerEl.querySelector(`.card--whiteboard[data-id="${item.id}"]`);
      if (!wbEl) continue;
      for (const task of item.tasks) {
        if (!task.dueAt) continue;
        const rowEl = wbEl.querySelector(`.wb-task-item[data-task-id="${task.id}"]`);
        if (rowEl) applyTaskDueClasses(rowEl, task);
      }
    }
  }

  function slotCenterPx(slot) {
    return {
      x: (slot.col + 0.5) * cellSize,
      y: (slot.row + 0.5) * cellSize,
    };
  }

  function getStringEndPx(strObj, endKey) {
    const norm = strObj ? strObj[`${endKey}Norm`] : null;
    if (norm && typeof norm.x === "number" && typeof norm.y === "number") {
      return { x: norm.x * boardW, y: norm.y * boardH };
    }
    return slotCenterPx(strObj[endKey]);
  }

  function ensureItemBox(item) {
    if (!item || !board) return null;
    if (
      item.box &&
      typeof item.box.x === "number" &&
      typeof item.box.y === "number" &&
      typeof item.box.w === "number" &&
      typeof item.box.h === "number" &&
      item.box.w > 0 &&
      item.box.h > 0
    ) {
      return item.box;
    }
    const cols = Math.max(1, board.grid.cols || 32);
    const rows = Math.max(1, board.grid.rows || 18);
    if (
      item.type === "whiteboard" ||
      item.type === "calendar" ||
      item.type === "player"
    ) {
      item.box = {
        x: item.slot.col / cols,
        y: item.slot.row / rows,
        w: item.span.w / cols,
        h: item.span.h / rows,
      };
    } else if (item.type === "shelf") {
      item.box = {
        x: item.slot.col / cols,
        y: item.slot.row / rows,
        w: item.span.w / cols,
        h: 1 / rows,
      };
    } else if (item.type === "dock") {
      const kCols = Math.max(1, Math.min(12, Math.round(item.span.w || 4)));
      const kRows = Math.max(1, Math.min(10, Math.round(item.span.h || 2)));
      item.box = {
        x: item.slot.col / cols,
        y: item.slot.row / rows,
        w: (kCols * 2) / cols,
        h: (kRows * 2) / rows,
      };
    }
    return item.box || null;
  }

  function ensureAllNormalizedBoxes() {
    if (!board) return;
    const cols = Math.max(1, board.grid.cols || 32);
    const rows = Math.max(1, board.grid.rows || 18);
    if (Array.isArray(board.items)) {
      for (const item of board.items) {
        ensureItemBox(item);
      }
    }
    if (Array.isArray(board.strings)) {
      for (const s of board.strings) {
        if (!s.startNorm) {
          s.startNorm = { x: (s.start.col + 0.5) / cols, y: (s.start.row + 0.5) / rows };
        }
        if (!s.endNorm) {
          s.endNorm = { x: (s.end.col + 0.5) / cols, y: (s.end.row + 0.5) / rows };
        }
      }
    }
  }

  function getItemPxRect(item) {
    const b = ensureItemBox(item);
    if (!b) {
      return {
        left: item.slot.col * cellSize,
        top: item.slot.row * cellSize,
        width: item.span.w * cellSize,
        height: item.span.h * cellSize,
      };
    }
    const left = b.x * boardW;
    const top = b.y * boardH;
    const width = b.w * boardW;
    const height = item.type === "shelf"
      ? Math.max(20, Math.round(30 * boardScale))
      : b.h * boardH;
    return { left, top, width, height };
  }

  function setItemBoxFromPx(item, left, top, width, height) {
    const bw = Math.max(1, boardW);
    const bh = Math.max(1, boardH);
    item.box = {
      x: Math.max(0, Math.min(1, left / bw)),
      y: Math.max(0, Math.min(1, top / bh)),
      w: Math.max(0.02, Math.min(1, width / bw)),
      h: Math.max(0.02, Math.min(1, height / bh)),
    };
    item.slot.col = Math.max(0, Math.min(board.grid.cols - 1, Math.round(left / cellSize)));
    item.slot.row = Math.max(0, Math.min(board.grid.rows - 1, Math.round(top / cellSize)));
  }

  function rectsOverlapPx(aL, aT, aW, aH, bL, bT, bW, bH, pad = 2) {
    return !(
      aL + aW <= bL + pad ||
      aL + pad >= bL + bW ||
      aT + aH <= bT + pad ||
      aT + pad >= bT + bH
    );
  }

  function canPlaceBoxPx(itemId, left, top, width, height, minTop = 0) {
    if (left < -1 || top < minTop - 1 || left + width > boardW + 1 || top + height > boardH + 1) {
      return false;
    }
    for (const other of board.items) {
      if (other.id === itemId) continue;
      if (
        other.type !== "whiteboard" &&
        other.type !== "calendar" &&
        other.type !== "player" &&
        other.type !== "dock" &&
        other.type !== "shelf"
      ) continue;
      const o = getItemPxRect(other);
      if (rectsOverlapPx(left, top, width, height, o.left, o.top, o.width, o.height, 2)) {
        return false;
      }
    }
    const pinR = Math.max(8, 10 * boardScale);
    for (const s of board.strings) {
      const p1 = getStringEndPx(s, "start");
      const p2 = getStringEndPx(s, "end");
      if (
        rectsOverlapPx(left, top, width, height, p1.x - pinR, p1.y - pinR, pinR * 2, pinR * 2, 0) ||
        rectsOverlapPx(left, top, width, height, p2.x - pinR, p2.y - pinR, pinR * 2, pinR * 2, 0)
      ) {
        return false;
      }
    }
    return true;
  }

  function showDropPreviewPx(left, top, width, height, isValid, isPinTarget = false) {
    const clampedL = Math.max(0, Math.min(Math.max(0, boardW - width), left));
    const clampedT = Math.max(0, Math.min(Math.max(0, boardH - height), top));
    const inBounds = left >= -1 && top >= -1 && left + width <= boardW + 1 && top + height <= boardH + 1;

    dropPreviewEl.style.left = `${inBounds ? left : clampedL}px`;
    dropPreviewEl.style.top = `${inBounds ? top : clampedT}px`;
    dropPreviewEl.style.width = `${width}px`;
    dropPreviewEl.style.height = `${height}px`;
    dropPreviewEl.classList.add("visible");
    dropPreviewEl.classList.toggle("is-pin-target", isPinTarget);
    dropPreviewEl.classList.toggle("valid", isValid);
    dropPreviewEl.classList.toggle("invalid", !isValid);
  }

  function applyTaskbarInsets(physInsets) {
    const dpr = window.devicePixelRatio || 1;
    taskbarInsets = {
      top: Math.round((physInsets.top || 0) / dpr),
      right: Math.round((physInsets.right || 0) / dpr),
      bottom: Math.round((physInsets.bottom || 0) / dpr),
      left: Math.round((physInsets.left || 0) / dpr),
    };
    const root = document.documentElement;
    root.style.setProperty("--inset-top", `${taskbarInsets.top}px`);
    root.style.setProperty("--inset-right", `${taskbarInsets.right}px`);
    root.style.setProperty("--inset-bottom", `${taskbarInsets.bottom}px`);
    root.style.setProperty("--inset-left", `${taskbarInsets.left}px`);
  }

  function updateGridMetrics() {
    const cols = board ? board.grid.cols : 32;
    const rows = board ? board.grid.rows : 18;
    const noteSize = board && board.settings ? board.settings.noteSize : 3.0;
    const margin = board && board.settings ? board.settings.boardMargin : 24;

    const availW = Math.max(240, window.innerWidth - taskbarInsets.left - taskbarInsets.right - margin * 2);
    const availH = Math.max(160, window.innerHeight - taskbarInsets.top - taskbarInsets.bottom - margin * 2);
    cellSize = Math.min(availW / cols, availH / rows);
    boardW = Math.max(240, cellSize * cols);
    boardH = Math.max(160, cellSize * rows);
    boardScale = Math.max(0.55, Math.min(1.6, boardW / 1872));

    const root = document.documentElement;
    root.style.setProperty("--cols", String(cols));
    root.style.setProperty("--rows", String(rows));
    root.style.setProperty("--cell", `${cellSize}px`);
    root.style.setProperty("--board-w", `${boardW}px`);
    root.style.setProperty("--board-h", `${boardH}px`);
    root.style.setProperty("--board-scale", String(boardScale));
    root.style.setProperty("--note-size", String(noteSize));
    document.body.classList.toggle("has-board-margin", margin > 0);
    const rawTheme = board && board.settings && board.settings.theme ? board.settings.theme : "retro";
    const activeTheme = THEME_LABELS[rawTheme] ? rawTheme : "retro";
    document.body.dataset.theme = activeTheme;
  }

  function rectsOverlap(aCol, aRow, aW, aH, bCol, bRow, bW, bH) {
    return !(
      aCol + aW <= bCol ||
      aCol >= bCol + bW ||
      aRow + aH <= bRow ||
      aRow >= bRow + bH
    );
  }

  // Whiteboard & Calendar tidak boleh bertabrakan dengan whiteboard/calendar/rak lain maupun pin ujung tali rami
  function getItemGridSpan(item) {
    if (item && item.type === "dock") {
      const kCols = Math.max(1, Math.min(12, Math.round(item.span.w || 4)));
      const kRows = Math.max(1, Math.min(10, Math.round(item.span.h || 2)));
      return { w: kCols * 2, h: kRows * 2 };
    }
    return { w: item.span.w, h: item.span.h };
  }

  function canPlaceWhiteboard(itemId, col, row, w, h) {
    const { cols, rows } = board.grid;
    if (col < 0 || row < 0 || col + w > cols || row + h > rows) return false;
    for (const other of board.items) {
      if (other.id === itemId) continue;
      if (other.type !== "whiteboard" && other.type !== "calendar" && other.type !== "player" && other.type !== "dock" && other.type !== "shelf") continue;
      const oSpan = getItemGridSpan(other);
      if (rectsOverlap(col, row, w, h, other.slot.col, other.slot.row, oSpan.w, oSpan.h)) {
        return false;
      }
    }
    for (const s of board.strings) {
      if (
        rectsOverlap(col, row, w, h, s.start.col, s.start.row, 1, 1) ||
        rectsOverlap(col, row, w, h, s.end.col, s.end.row, 1, 1)
      ) {
        return false;
      }
    }
    return true;
  }

  function canPlaceShelf(shelfId, col, row, w) {
    const { cols, rows } = board.grid;
    // Minimal row >= 1 supaya barang di atas rak tetap punya ruang di atasnya
    if (col < 0 || row < 1 || col + w > cols || row + 1 > rows) return false;
    for (const other of board.items) {
      if (other.id === shelfId) continue;
      if (other.type !== "whiteboard" && other.type !== "calendar" && other.type !== "player" && other.type !== "dock" && other.type !== "shelf") continue;
      const oSpan = getItemGridSpan(other);
      if (rectsOverlap(col, row, w, 1, other.slot.col, other.slot.row, oSpan.w, oSpan.h)) {
        return false;
      }
    }
    for (const s of board.strings) {
      if (
        rectsOverlap(col, row, w, 1, s.start.col, s.start.row, 1, 1) ||
        rectsOverlap(col, row, w, 1, s.end.col, s.end.row, 1, 1)
      ) {
        return false;
      }
    }
    return true;
  }

  function findFirstFreeShelfSlot(w) {
    const { cols, rows } = board.grid;
    for (let r = rows - 2; r >= 2; r--) {
      for (let c = 1; c <= cols - w; c++) {
        if (canPlaceShelf(null, c, r, w)) return { col: c, row: r };
      }
    }
    return null;
  }

  function findFirstFreeWhiteboardSlot(w, h) {
    const { cols, rows } = board.grid;
    for (let r = 0; r <= rows - h; r++) {
      for (let c = 0; c <= cols - w; c++) {
        if (canPlaceWhiteboard(null, c, r, w, h)) return { col: c, row: r };
      }
    }
    return null;
  }

  // Pin tali tidak boleh menembus whiteboard maupun menimpa pin tali lain (tapi badan tali boleh di depan whiteboard!)
  function canPlacePin(col, row, excludeStringId, excludeEnd) {
    const { cols, rows } = board.grid;
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;

    const px = (col + 0.5) * cellSize;
    const py = (row + 0.5) * cellSize;
    const pinR = Math.max(6, Math.min(10, cellSize * 0.3));

    for (const item of board.items) {
      if (
        item.type !== "whiteboard" &&
        item.type !== "calendar" &&
        item.type !== "player" &&
        item.type !== "dock"
      ) continue;
      const r = getItemPxRect(item);
      if (rectsOverlapPx(px - pinR, py - pinR, pinR * 2, pinR * 2, r.left, r.top, r.width, r.height, 0)) {
        return false;
      }
    }

    for (const s of board.strings) {
      if (!(s.id === excludeStringId && excludeEnd === "start")) {
        const p = getStringEndPx(s, "start");
        if (Math.hypot(p.x - px, p.y - py) < cellSize * 0.55) return false;
      }
      if (!(s.id === excludeStringId && excludeEnd === "end")) {
        const p = getStringEndPx(s, "end");
        if (Math.hypot(p.x - px, p.y - py) < cellSize * 0.55) return false;
      }
    }
    return true;
  }

  /* =========================================================
     UNIFIED PER-STRING LAYERING
     Order in board.strings: index 0 = back, higher index = front.
     Each string gets a 50-slot z-index band:
       Whiteboards: z = 10
       String i:
         zBase = 20 + i * 50
         Pin:   zBase + 1
         Twine: zBase + 2
         Notes: zBase + 5 + localIndex
     ========================================================= */
  function getStringZBase(stringId) {
    const idx = board.strings.findIndex((s) => s.id === stringId);
    return 20 + Math.max(0, idx) * 50;
  }

  function bringStringToFront(stringId) {
    const idx = board.strings.findIndex((s) => s.id === stringId);
    if (idx === -1 || idx === board.strings.length - 1) return false;
    const [strObj] = board.strings.splice(idx, 1);
    board.strings.push(strObj);
    return true;
  }

  function bringNoteToFrontWithinItsString(itemId) {
    const idx = board.items.findIndex((it) => it.id === itemId);
    if (idx === -1 || idx === board.items.length - 1) return false;
    const [item] = board.items.splice(idx, 1);
    board.items.push(item);
    return true;
  }

  function applyUnifiedZIndices() {
    // Update z-index untuk setiap pin, svg tali, dan note berdasarkan urutan board.strings
    const localNoteCounters = new Map();

    for (let i = 0; i < board.strings.length; i++) {
      const s = board.strings[i];
      const zBase = 20 + i * 50;

      const svgEl = sceneLayerEl.querySelector(`.string-svg[data-string-id="${s.id}"]`);
      if (svgEl) svgEl.style.zIndex = String(zBase + 2);

      sceneLayerEl.querySelectorAll(`.string-pin[data-string-id="${s.id}"]`).forEach((pinEl) => {
        pinEl.style.zIndex = String(zBase + 1);
      });
    }

    for (const item of board.items) {
      if (item.type !== "note" && item.type !== "polaroid") continue;
      const el = sceneLayerEl.querySelector(`.card[data-id="${item.id}"]`);
      if (!el) continue;
      const sid = item.stringId;
      const zBase = getStringZBase(sid);
      const localIdx = localNoteCounters.get(sid) || 0;
      localNoteCounters.set(sid, localIdx + 1);
      el.style.zIndex = String(zBase + 5 + Math.min(localIdx, 40));
    }
  }

  /* =========================================================
     TWINE ROPE PHYSICS ENGINE (Tight Natural Tension + Sag-Driven)
     ========================================================= */
  function getStringEndpointsPx(strObj) {
    const state = ropeStates.get(strObj.id);
    const pStart =
      state && state.dragOverride && state.dragOverride.end === "start"
        ? { x: state.dragOverride.x, y: state.dragOverride.y }
        : getStringEndPx(strObj, "start");
    const pEnd =
      state && state.dragOverride && state.dragOverride.end === "end"
        ? { x: state.dragOverride.x, y: state.dragOverride.y }
        : getStringEndPx(strObj, "end");
    return { pStart, pEnd };
  }

  function ensureRopeState(strObj) {
    let state = ropeStates.get(strObj.id);
    const { pStart, pEnd } = getStringEndpointsPx(strObj);
    if (!state || state.nodes.length !== ROPE_SEGMENTS + 1) {
      const nodes = [];
      for (let i = 0; i <= ROPE_SEGMENTS; i++) {
        const u = i / ROPE_SEGMENTS;
        const x = pStart.x + (pEnd.x - pStart.x) * u;
        const y = pStart.y + (pEnd.y - pStart.y) * u;
        nodes.push({ x, y, ox: x, oy: y });
      }
      state = { nodes, dragOverride: null };
      ropeStates.set(strObj.id, state);
    }
    return state;
  }

  function computeRopeParameters(strObj, attachedNotes) {
    const { pStart, pEnd } = getStringEndpointsPx(strObj);
    const dx = pEnd.x - pStart.x;
    const dy = pEnd.y - pStart.y;
    const dist = Math.max(1, Math.hypot(dx, dy));

    // 1.0 ketika horizontal, 0.0 ketika lurus vertikal
    const horizRatio = Math.abs(dx) / dist;
    const noteCount = attachedNotes.length;
    const sizeFactor = board.settings.noteSize / 3.0;

    // Target sag terkontrol dalam piksel (tidak melendut berlebihan pada tali panjang!):
    // - 0 note: hampir tegang lurus (lendutan alami hanya ~0.16 sel / ~6px)
    // - Ada notes: bertambah halus per note, dibatasi max ~1.65 sel
    const emptySag = Math.min(cellSize * 0.16, dist * 0.012);
    const loadSag = Math.min(noteCount, 6) * cellSize * 0.22 * sizeFactor;
    const maxAllowedSag = Math.min(cellSize * 1.65, dist * 0.12);
    const targetSag = Math.min(maxAllowedSag, emptySag + loadSag) * Math.pow(horizRatio, 0.9);

    // Rumus panjang busur parabola: L ≈ dist + (8 * sag^2) / (3 * dist)
    const extraLen = (8 * targetSag * targetSag) / (3 * dist);
    const restLen = dist + extraLen;
    const segLen = restLen / ROPE_SEGMENTS;

    return { pStart, pEnd, dist, horizRatio, segLen };
  }

  function stepRopePhysics(strObj, substeps = 2) {
    const state = ensureRopeState(strObj);
    const nodes = state.nodes;
    const attachedNotes = board.items.filter(
      (it) => it.type === "note" && it.stringId === strObj.id && it.id !== activeDraggedNoteId
    );
    const { pStart, pEnd, segLen } = computeRopeParameters(strObj, attachedNotes);

    const nodeWeights = new Float32Array(ROPE_SEGMENTS + 1);
    const ropeGravity = Math.max(0.22, cellSize * 0.006);
    const noteWeightFactor = Math.max(1.1, cellSize * 0.042) * (board.settings.noteSize / 3.0);

    for (let i = 1; i < ROPE_SEGMENTS; i++) {
      nodeWeights[i] = ropeGravity;
    }

    for (const note of attachedNotes) {
      const t = Math.max(0.04, Math.min(0.96, typeof note.t === "number" ? note.t : 0.5));
      const exactIdx = t * ROPE_SEGMENTS;
      const idx0 = Math.floor(exactIdx);
      const frac = exactIdx - idx0;
      if (idx0 >= 1 && idx0 < ROPE_SEGMENTS) {
        nodeWeights[idx0] += noteWeightFactor * (1 - frac);
      }
      if (idx0 + 1 >= 1 && idx0 + 1 < ROPE_SEGMENTS) {
        nodeWeights[idx0 + 1] += noteWeightFactor * frac;
      }
    }

    const damping = 0.85;
    const constraintIterations = 24;

    for (let s = 0; s < substeps; s++) {
      for (let i = 1; i < ROPE_SEGMENTS; i++) {
        const n = nodes[i];
        const vx = (n.x - n.ox) * damping;
        const vy = (n.y - n.oy) * damping;
        n.ox = n.x;
        n.oy = n.y;
        n.x += vx;
        n.y += vy + nodeWeights[i];
      }

      nodes[0].x = pStart.x;
      nodes[0].y = pStart.y;
      nodes[0].ox = pStart.x;
      nodes[0].oy = pStart.y;

      nodes[ROPE_SEGMENTS].x = pEnd.x;
      nodes[ROPE_SEGMENTS].y = pEnd.y;
      nodes[ROPE_SEGMENTS].ox = pEnd.x;
      nodes[ROPE_SEGMENTS].oy = pEnd.y;

      for (let iter = 0; iter < constraintIterations; iter++) {
        for (let i = 0; i < ROPE_SEGMENTS; i++) {
          const a = nodes[i];
          const b = nodes[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.0001;
          const diff = (d - segLen) / d;

          if (i === 0) {
            b.x -= dx * diff;
            b.y -= dy * diff;
          } else if (i + 1 === ROPE_SEGMENTS) {
            a.x += dx * diff;
            a.y += dy * diff;
          } else {
            a.x += dx * diff * 0.5;
            a.y += dy * diff * 0.5;
            b.x -= dx * diff * 0.5;
            b.y -= dy * diff * 0.5;
          }
        }
      }
    }
  }

  function sampleRopePoint(stringId, t) {
    const state = ropeStates.get(stringId);
    if (!state || !state.nodes.length) return { x: 0, y: 0, angleDeg: 0 };
    const nodes = state.nodes;
    const clampedT = Math.max(0.03, Math.min(0.97, t));
    const exact = clampedT * ROPE_SEGMENTS;
    const i0 = Math.min(ROPE_SEGMENTS - 1, Math.floor(exact));
    const i1 = i0 + 1;
    const frac = exact - i0;

    const a = nodes[i0];
    const b = nodes[i1];
    const x = a.x + (b.x - a.x) * frac;
    const y = a.y + (b.y - a.y) * frac;

    const pPrev = nodes[Math.max(0, i0 - 1)];
    const pNext = nodes[Math.min(ROPE_SEGMENTS, i1 + 1)];
    let dx = pNext.x - pPrev.x;
    let dy = pNext.y - pPrev.y;
    if (dx < 0) {
      dx = -dx;
      dy = -dy;
    }
    const rawAngle = Math.atan2(dy, dx) * (180 / Math.PI);
    const isNearVertical = Math.abs(dx) < Math.abs(dy) * 0.35;
    const noteTiltDeg = isNearVertical ? 0 : Math.max(-8, Math.min(8, rawAngle * 0.22));

    return { x, y, angleDeg: noteTiltDeg };
  }

  function findClosestPointOnAnyString(px, py) {
    let best = null;
    for (const s of board.strings) {
      const state = ropeStates.get(s.id);
      if (!state) continue;
      const nodes = state.nodes;
      for (let i = 0; i < ROPE_SEGMENTS; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const vx = b.x - a.x;
        const vy = b.y - a.y;
        const lenSq = vx * vx + vy * vy || 1;
        const proj = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / lenSq));
        const cx = a.x + vx * proj;
        const cy = a.y + vy * proj;
        const dist = Math.hypot(px - cx, py - cy);
        const t = (i + proj) / ROPE_SEGMENTS;
        if (!best || dist < best.dist) {
          best = {
            stringId: s.id,
            t: Math.max(0.05, Math.min(0.95, t)),
            x: cx,
            y: cy,
            dist,
          };
        }
      }
    }
    return best;
  }

  function buildSmoothSvgPath(nodes) {
    if (nodes.length < 2) return "";
    let d = `M ${nodes[0].x.toFixed(1)} ${nodes[0].y.toFixed(1)}`;
    for (let i = 1; i < nodes.length - 1; i++) {
      const mx = (nodes[i].x + nodes[i + 1].x) * 0.5;
      const my = (nodes[i].y + nodes[i + 1].y) * 0.5;
      d += ` Q ${nodes[i].x.toFixed(1)} ${nodes[i].y.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = nodes[nodes.length - 1];
    d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    return d;
  }

  function updateStringsAndClippedNotesDOM() {
    for (const s of board.strings) {
      const state = ropeStates.get(s.id);
      if (!state) continue;
      const d = buildSmoothSvgPath(state.nodes);
      const svgEl = sceneLayerEl.querySelector(`.string-svg[data-string-id="${s.id}"]`);
      if (svgEl) {
        svgEl.querySelectorAll("path").forEach((p) => p.setAttribute("d", d));
      }
    }

    const defaultNoteW = board.settings.noteSize * 44 * boardScale;
    for (const item of board.items) {
      if ((item.type !== "note" && item.type !== "polaroid") || item.id === activeDraggedNoteId) continue;
      const el = sceneLayerEl.querySelector(`.card[data-id="${item.id}"]`);
      if (!el || !item.stringId) continue;

      const cardW = el.offsetWidth || defaultNoteW;
      const sample = sampleRopePoint(item.stringId, typeof item.t === "number" ? item.t : 0.5);
      el.style.left = `${sample.x - cardW * 0.5}px`;
      el.style.top = `${sample.y}px`;
      el.style.transform = `rotate(${sample.angleDeg.toFixed(2)}deg)`;
    }
  }

  function wakePhysics(frames = 75) {
    physicsFramesLeft = Math.max(physicsFramesLeft, frames);
    if (physicsRafId !== null) return;

    function tick() {
      for (const s of board.strings) {
        stepRopePhysics(s, 2);
      }
      updateStringsAndClippedNotesDOM();

      physicsFramesLeft--;
      if (physicsFramesLeft > 0) {
        physicsRafId = requestAnimationFrame(tick);
      } else {
        physicsRafId = null;
      }
    }
    physicsRafId = requestAnimationFrame(tick);
  }

  function settlePhysicsImmediately() {
    for (const s of board.strings) {
      ensureRopeState(s);
      for (let i = 0; i < 45; i++) {
        stepRopePhysics(s, 2);
      }
    }
    updateStringsAndClippedNotesDOM();
  }

  function resetAllRopeStates() {
    ropeStates.clear();
    for (const s of board.strings) {
      ensureRopeState(s);
    }
    settlePhysicsImmediately();
  }

  /* =========================================================
     DROP & CLIP PREVIEWS
     ========================================================= */
  function showClipPreview(hit) {
    sceneLayerEl.querySelectorAll(".string-svg").forEach((svgEl) => {
      svgEl.classList.toggle("is-highlight", Boolean(hit && svgEl.dataset.stringId === hit.stringId));
    });
    const dot = document.getElementById("twine-clip-preview");
    if (!dot) return;
    if (hit) {
      dot.setAttribute("cx", hit.x.toFixed(1));
      dot.setAttribute("cy", hit.y.toFixed(1));
      dot.classList.add("visible");
    } else {
      dot.classList.remove("visible");
    }
  }

  function showDropPreview(col, row, w, h, isValid, isPinTarget = false, exactPx = null) {
    const clampedCol = Math.max(0, Math.min(board.grid.cols - w, col));
    const clampedRow = Math.max(0, Math.min(board.grid.rows - h, row));
    const inBounds = col >= 0 && row >= 0 && col + w <= board.grid.cols && row + h <= board.grid.rows;

    dropPreviewEl.style.left = `calc(${inBounds ? col : clampedCol} * var(--cell))`;
    dropPreviewEl.style.top = `calc(${inBounds ? row : clampedRow} * var(--cell))`;
    if (exactPx && exactPx.wPx && exactPx.hPx) {
      dropPreviewEl.style.width = `${exactPx.wPx}px`;
      dropPreviewEl.style.height = `${exactPx.hPx}px`;
    } else {
      dropPreviewEl.style.width = `calc(${w} * var(--cell))`;
      dropPreviewEl.style.height = `calc(${h} * var(--cell))`;
    }
    dropPreviewEl.classList.add("visible");
    dropPreviewEl.classList.toggle("is-pin-target", isPinTarget);
    dropPreviewEl.classList.toggle("valid", isValid);
    dropPreviewEl.classList.toggle("invalid", !isValid);
  }

  function hideDropPreview() {
    dropPreviewEl.classList.remove("visible", "valid", "invalid", "is-pin-target");
  }

  /* =========================================================
     DRAG HANDLERS: PIN, WHITEBOARD, NOTE
     ========================================================= */
  function attachPinDragHandler(pinEl, strObj, endKey) {
    pinEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest(".string-delete-btn")) return;

      const boardRect = boardEl.getBoundingClientRect();
      const origSlot = { ...strObj[endKey] };
      let targetCol = origSlot.col;
      let targetRow = origSlot.row;
      let targetValid = true;

      const orderChanged = bringStringToFront(strObj.id);
      if (orderChanged) applyUnifiedZIndices();

      pinEl.classList.add("dragging");
      document.body.classList.add("is-dragging-grid");
      try { pinEl.setPointerCapture(e.pointerId); } catch (_) {}

      const state = ensureRopeState(strObj);

      function onMove(ev) {
        const px = ev.clientX - boardRect.left;
        const py = ev.clientY - boardRect.top;
        pinEl.style.left = `${px}px`;
        pinEl.style.top = `${py}px`;

        state.dragOverride = { end: endKey, x: px, y: py };
        wakePhysics(40);

        targetCol = Math.floor(px / cellSize);
        targetRow = Math.floor(py / cellSize);
        targetValid = canPlacePin(targetCol, targetRow, strObj.id, endKey);
        showDropPreview(targetCol, targetRow, 1, 1, targetValid, true);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function finish(commit) {
        cleanup();
        try {
          if (pinEl.hasPointerCapture(e.pointerId)) {
            pinEl.releasePointerCapture(e.pointerId);
          }
        } catch (_) {}
        pinEl.classList.remove("dragging");
        document.body.classList.remove("is-dragging-grid");
        hideDropPreview();
        state.dragOverride = null;

        let saved = false;
        if (commit && targetValid && (targetCol !== origSlot.col || targetRow !== origSlot.row)) {
          strObj[endKey].col = targetCol;
          strObj[endKey].row = targetRow;
          strObj[`${endKey}Norm`] = {
            x: (targetCol + 0.5) / Math.max(1, board.grid.cols),
            y: (targetRow + 0.5) / Math.max(1, board.grid.rows),
          };
          saved = true;
        } else if (commit && !targetValid) {
          showToast("Pin tidak bisa menembus whiteboard atau lubang yang sudah terisi");
        }

        const snapped = getStringEndPx(strObj, endKey);
        pinEl.style.left = `${snapped.x}px`;
        pinEl.style.top = `${snapped.y}px`;
        wakePhysics(80);
        syncInteractiveRects();

        if (saved || orderChanged) saveBoardData();
      }

      function onUp() { finish(true); }
      function onCancel() { finish(false); }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function attachWhiteboardDrag(handleEl, cardEl, item) {
    handleEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button, input, textarea")) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origRect = getItemPxRect(item);

      let isDragging = false;
      let targetLeft = origRect.left;
      let targetTop = origRect.top;
      let targetValid = true;

      try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          cardEl.classList.add("dragging");
          document.body.classList.add("is-dragging-grid");
        }
        if (!isDragging) return;

        cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        // Snap-to-hole: magnet ke lubang pegboard terdekat tanpa mengubah ukuran fisik widget
        targetLeft = Math.round((origRect.left + dx) / cellSize) * cellSize;
        targetTop = Math.round((origRect.top + dy) / cellSize) * cellSize;
        targetValid = canPlaceBoxPx(item.id, targetLeft, targetTop, origRect.width, origRect.height, 0);
        showDropPreviewPx(targetLeft, targetTop, origRect.width, origRect.height, targetValid, false);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (handleEl.hasPointerCapture(e.pointerId)) {
            handleEl.releasePointerCapture(e.pointerId);
          }
        } catch (_) {}
        if (!isDragging) return;

        document.body.classList.remove("is-dragging-grid");
        hideDropPreview();
        const moved = Math.abs(targetLeft - origRect.left) > 0.5 || Math.abs(targetTop - origRect.top) > 0.5;
        if (targetValid && moved) {
          setItemBoxFromPx(item, targetLeft, targetTop, origRect.width, origRect.height);
          // Terapkan posisi baru selagi .dragging (transition: none) masih aktif agar tidak animasi dari posisi lama!
          cardEl.style.transform = "";
          cardEl.style.left = `${targetLeft}px`;
          cardEl.style.top = `${targetTop}px`;
          void cardEl.offsetWidth;
          cardEl.classList.remove("dragging");
          saveBoardData();
          syncInteractiveRects();
        } else {
          cardEl.classList.remove("dragging");
          cardEl.classList.add("snap-back");
          cardEl.style.transform = "translate3d(0, 0, 0)";
          setTimeout(() => {
            cardEl.classList.remove("snap-back");
            cardEl.style.transform = "";
          }, 190);
          if (!targetValid) showToast("Slot terisi pin tali/papan lain atau di luar grid");
        }
      }

      function onCancel() {
        cleanup();
        document.body.classList.remove("is-dragging-grid");
        cardEl.classList.remove("dragging");
        cardEl.style.transform = "";
        hideDropPreview();
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function attachNoteDrag(cardEl, item) {
    cardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(cardEl.style.left) || 0;
      const origTop = parseFloat(cardEl.style.top) || 0;
      const noteWidth = board.settings.noteSize * cellSize;

      let isDragging = false;
      let candidateHit = null;

      // Angkat seluruh grup tali note ini ke depan (agar layering antar tali selalu seragam!)
      // dan angkat note ini di dalam talinya sendiri
      const strChanged = bringStringToFront(item.stringId);
      const noteChanged = bringNoteToFrontWithinItsString(item.id);
      if (strChanged || noteChanged) {
        applyUnifiedZIndices();
      }

      try { cardEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          activeDraggedNoteId = item.id;
          cardEl.classList.add("dragging");
          wakePhysics(65);
        }
        if (!isDragging) return;

        const newLeft = origLeft + dx;
        const newTop = origTop + dy;
        cardEl.style.left = `${newLeft}px`;
        cardEl.style.top = `${newTop}px`;
        cardEl.style.transform = "scale(1.04) rotate(-2deg)";

        const clipX = newLeft + noteWidth * 0.5;
        const clipY = newTop;

        const closest = findClosestPointOnAnyString(clipX, clipY);
        const snapRadius = Math.max(64, cellSize * 2.4);
        if (closest && closest.dist <= snapRadius) {
          candidateHit = closest;
          showClipPreview(closest);
        } else {
          candidateHit = null;
          showClipPreview(null);
        }
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (cardEl.hasPointerCapture(e.pointerId)) {
            cardEl.releasePointerCapture(e.pointerId);
          }
        } catch (_) {}

        if (!isDragging) {
          if (strChanged || noteChanged) saveBoardData();
          return;
        }

        activeDraggedNoteId = null;
        cardEl.classList.remove("dragging");
        showClipPreview(null);

        if (candidateHit) {
          item.stringId = candidateHit.stringId;
          item.t = Number(candidateHit.t.toFixed(4));
          item.slot = {
            col: Math.max(0, Math.min(board.grid.cols - 1, Math.floor(candidateHit.x / cellSize))),
            row: Math.max(0, Math.min(board.grid.rows - 1, Math.floor(candidateHit.y / cellSize))),
          };
          bringStringToFront(item.stringId);
          applyUnifiedZIndices();

          const state = ropeStates.get(item.stringId);
          if (state) {
            const idx = Math.max(1, Math.min(ROPE_SEGMENTS - 1, Math.round(item.t * ROPE_SEGMENTS)));
            state.nodes[idx].y += Math.max(4, cellSize * 0.14);
          }
          wakePhysics(85);
          saveBoardData();
          setTimeout(syncInteractiveRects, 220);
        } else {
          cardEl.classList.add("snap-back");
          updateStringsAndClippedNotesDOM();
          setTimeout(() => cardEl.classList.remove("snap-back"), 200);
          wakePhysics(50);
          showToast("Tempelkan jepitan note pada tali rami");
        }
      }

      function onCancel() {
        cleanup();
        activeDraggedNoteId = null;
        cardEl.classList.remove("dragging");
        showClipPreview(null);
        updateStringsAndClippedNotesDOM();
        wakePhysics(40);
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  /* =========================================================
     SCENE RENDERING (WHITEBOARDS + PER-STRING SVGs/PINS + NOTES)
     ========================================================= */
  function positionShelfMountedItem(el, item) {
    const shelf = board.items.find((it) => it.id === item.shelfId && it.type === "shelf");
    if (!shelf) return;

    const sr = getItemPxRect(shelf);
    const shelfLeft = sr.left;
    const shelfWidth = sr.width;
    const plankHeight = Math.max(16, Math.min(26, Math.round(sr.height * 0.62)));
    const shelfTopSurfaceY = sr.top + sr.height - Math.round(sr.height * 0.22) - plankHeight;

    let itemWidth;
    let itemHeight;
    if (item.type === "vault") {
      itemWidth = Math.round(78 * boardScale);
      itemHeight = Math.round(70 * boardScale);
    } else if (item.type === "clock") {
      itemWidth = Math.round(176 * boardScale);
      itemHeight = Math.round(96 * boardScale);
    } else if (item.type === "decor") {
      itemWidth = Math.round(72 * boardScale);
      itemHeight = Math.round(78 * boardScale);
    } else if (item.type === "caddy") {
      itemWidth = Math.round(70 * boardScale);
      itemHeight = Math.round(68 * boardScale);
    } else {
      itemWidth = Math.round(62 * boardScale);
      itemHeight = Math.round(68 * boardScale);
    }

    el.style.width = `${itemWidth}px`;
    el.style.height = `${itemHeight}px`;

    const offset = Math.max(0.08, Math.min(0.92, typeof item.shelfOffset === "number" ? item.shelfOffset : 0.5));
    const centerX = shelfLeft + offset * shelfWidth;
    const clampedX = Math.max(shelfLeft + itemWidth * 0.35, Math.min(shelfLeft + shelfWidth - itemWidth * 0.35, centerX));

    el.style.left = `${clampedX - itemWidth * 0.5}px`;
    el.style.top = `${shelfTopSurfaceY - itemHeight + 2}px`;
  }

  function updateItemsOnShelf(shelfId, dxPx = 0, dyPx = 0) {
    for (const item of board.items) {
      if (item.shelfId !== shelfId) continue;
      const el = sceneLayerEl.querySelector(`.card[data-id="${item.id}"]`);
      if (!el) continue;
      if (dxPx !== 0 || dyPx !== 0) {
        el.style.transform = `translate3d(${dxPx}px, ${dyPx}px, 0)`;
      } else {
        el.style.transform = "";
        if (item.type !== "journal") {
          positionShelfMountedItem(el, item);
        }
      }
    }
    sceneLayerEl.querySelectorAll(`.journal-bookend[data-shelf-id="${shelfId}"]`).forEach((be) => {
      be.style.transform = dxPx !== 0 || dyPx !== 0 ? `translate3d(${dxPx}px, ${dyPx}px, 0)` : "";
    });
    if (dxPx === 0 && dyPx === 0) {
      layoutJournalsOnShelf(shelfId);
    }
  }

  /* =========================================================
     JOURNAL BOOKS (2-Page Flipping Book, Seeded Organic Size, Group Move)
     ========================================================= */
  let journalCreateColor = "burgundy";
  let pendingUnlockJournalId = null;
  let activeJournalId = null;
  let activeSpreadIndex = 0; // 0 => Hal. 1-2, 1 => Hal. 3-4, dst.
  let journalSaveTimer = null;

  function seededUnit(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 1000) / 1000;
  }

  async function hashPassword(plain) {
    if (!plain) return "";
    const salted = `pegboard-journal-v1::${plain}`;
    if (window.crypto && window.crypto.subtle) {
      const data = new TextEncoder().encode(salted);
      const digest = await window.crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    let h = 2166136261;
    for (let i = 0; i < salted.length; i++) {
      h ^= salted.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv_${(h >>> 0).toString(16)}`;
  }

  // Ketebalan: 6 level (naik per 5 halaman: 1-5, 6-10, 11-15, 16-20, 21-25, 26+)
  // Ketinggian: dapat diatur acak (min..max) atau seragam lewat Pengaturan Pegboard
  function getJournalDimensions(item) {
    const pages = Array.isArray(item.pages) ? item.pages : [];
    const pageCount = Math.max(1, pages.length);

    const thicknessLevels = [16, 21, 26, 31, 36, 42];
    const thicknessIdx = Math.min(thicknessLevels.length - 1, Math.floor((pageCount - 1) / 5));
    const width = thicknessLevels[thicknessIdx];

    const s = (board && board.settings) || {};
    const isRandom = typeof s.journalRandomHeight === "boolean" ? s.journalRandomHeight : true;
    const rawMin = typeof s.journalMinHeight === "number" ? s.journalMinHeight : 46;
    const rawMax = typeof s.journalMaxHeight === "number" ? s.journalMaxHeight : 88;
    const uniformH = typeof s.journalUniformHeight === "number" ? s.journalUniformHeight : 68;

    let height;
    if (!isRandom) {
      height = Math.round(Math.max(36, Math.min(140, uniformH)));
    } else {
      const minH = Math.max(36, Math.min(rawMin, rawMax));
      const maxH = Math.min(140, Math.max(rawMin, rawMax));
      const ratio = seededUnit(`${item.id}:h`);
      height = Math.round(minH + ratio * (maxH - minH));
    }

    return { width, height };
  }

  function getSortedJournalsOnShelf(shelfId) {
    return board.items
      .filter((it) => it.type === "journal" && it.shelfId === shelfId)
      .sort((a, b) => (a.shelfOrder ?? 999) - (b.shelfOrder ?? 999));
  }

  function getJournalGroupTotalWidth(books) {
    if (books.length === 0) return 0;
    let total = 0;
    books.forEach((b, i) => {
      total += getJournalDimensions(b).width + (i > 0 ? 2 : 0);
    });
    return total;
  }

  function layoutJournalsOnShelf(shelfId) {
    const shelf = board.items.find((it) => it.id === shelfId && it.type === "shelf");
    if (!shelf) return;

    // Bersihkan bookend lama untuk rak ini sebelum dirender ulang
    sceneLayerEl.querySelectorAll(`.journal-bookend[data-shelf-id="${shelfId}"]`).forEach((n) => n.remove());

    const books = getSortedJournalsOnShelf(shelfId);
    if (books.length === 0) return;

    const sr = getItemPxRect(shelf);
    const shelfLeft = sr.left;
    const shelfWidth = sr.width;
    const plankHeight = Math.max(16, Math.min(26, Math.round(sr.height * 0.62)));
    const shelfTopSurfaceY = sr.top + sr.height - Math.round(sr.height * 0.22) - plankHeight;

    const bookendW = 11;
    const groupW = getJournalGroupTotalWidth(books);
    const totalSpanW = groupW + bookendW * 2 + 4;

    const rawOffset = typeof shelf.journalOffset === "number" ? shelf.journalOffset : 0.06;
    const desiredStart = shelfLeft + rawOffset * shelfWidth;
    const minStart = shelfLeft + bookendW + 4;
    const maxStart = Math.max(minStart, shelfLeft + shelfWidth - groupW - bookendW - 4);
    const startX = Math.max(minStart, Math.min(maxStart, desiredStart));

    const boardTop = boardEl ? boardEl.getBoundingClientRect().top : 0;
    const maxAvailAbove = Math.max(36, Math.floor(shelfTopSurfaceY + boardTop - 6));

    let cursorX = startX;
    books.forEach((book, idx) => {
      book.shelfOrder = idx;
      const el = sceneLayerEl.querySelector(`.card--journal[data-id="${book.id}"]`);
      const { width, height: rawHeight } = getJournalDimensions(book);
      const height = Math.min(rawHeight, maxAvailAbove);
      if (el) {
        const bookTop = shelfTopSurfaceY - height + 2;
        el.style.width = `${width}px`;
        el.style.height = `${height}px`;
        el.style.left = `${cursorX}px`;
        el.style.top = `${bookTop}px`;
        // Jika puncak buku terlalu dekat tepi atas layar, balik tooltip ke bawah rak agar tetap terbaca
        el.classList.toggle("tooltip-below", boardTop + bookTop < 46);
      }
      cursorX += width + 2;
    });

    // Pasang sepasang penyangga buku (bookends) di kiri & kanan grup agar seluruh grup mudah digeser ke mana saja di rak!
    const leftEndX = startX - bookendW - 2;
    const rightEndX = cursorX;
    for (const [side, bx] of [
      ["left", leftEndX],
      ["right", rightEndX],
    ]) {
      const be = document.createElement("div");
      be.className = "journal-bookend";
      be.dataset.shelfId = shelfId;
      be.dataset.side = side;
      be.title = "Drag penyangga ini untuk memindahkan seluruh grup buku jurnal sekaligus";
      be.style.left = `${Math.max(shelfLeft, Math.min(shelfLeft + shelfWidth - bookendW, bx))}px`;
      be.style.top = `${shelfTopSurfaceY - 34}px`;
      attachBookGroupDrag(be, shelf);
      sceneLayerEl.appendChild(be);
    }
  }

  function attachBookGroupDrag(handleEl, shelf) {
    handleEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();

      const shelfId = shelf.id;
      const books = getSortedJournalsOnShelf(shelfId);
      if (books.length === 0) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const groupEls = [
        ...books.map((b) => sceneLayerEl.querySelector(`.card--journal[data-id="${b.id}"]`)).filter(Boolean),
        ...Array.from(sceneLayerEl.querySelectorAll(`.journal-bookend[data-shelf-id="${shelfId}"]`)),
      ];
      const firstBookEl = groupEls[0];
      const origGroupLeft = parseFloat(firstBookEl.style.left) || 0;
      const groupW = getJournalGroupTotalWidth(books);
      const origBottomY = (parseFloat(firstBookEl.style.top) || 0) + (parseFloat(firstBookEl.style.height) || 60);

      let isDragging = false;
      let candidateShelf = null;

      try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          groupEls.forEach((el) => el.classList.add("dragging"));
        }
        if (!isDragging) return;

        groupEls.forEach((el) => {
          el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        });

        const centerX = origGroupLeft + dx + groupW * 0.5;
        const bottomY = origBottomY + dy;
        candidateShelf = findClosestShelfForItem(centerX, bottomY);
        highlightShelfTarget(candidateShelf ? candidateShelf.shelfId : null);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp(upEv) {
        cleanup();
        try {
          if (handleEl.hasPointerCapture(e.pointerId)) handleEl.releasePointerCapture(e.pointerId);
        } catch (_) {}
        if (!isDragging) return;

        const dx = upEv.clientX - startX;
        groupEls.forEach((el) => {
          el.classList.remove("dragging");
          el.style.transform = "";
        });
        highlightShelfTarget(null);

        if (candidateShelf) {
          const targetShelf = board.items.find((it) => it.id === candidateShelf.shelfId && it.type === "shelf");
          if (targetShelf) {
            const targetLeft = targetShelf.slot.col * cellSize;
            const targetWidth = targetShelf.span.w * cellSize;
            const newStartX = origGroupLeft + dx;
            targetShelf.journalOffset = Math.max(0.02, Math.min(0.95, (newStartX - targetLeft) / Math.max(1, targetWidth)));

            if (targetShelf.id !== shelfId) {
              const existingCount = getSortedJournalsOnShelf(targetShelf.id).length;
              books.forEach((b, idx) => {
                b.shelfId = targetShelf.id;
                b.shelfOrder = existingCount + idx;
              });
              layoutJournalsOnShelf(shelfId);
            }
            layoutJournalsOnShelf(targetShelf.id);
            saveBoardData();
            syncInteractiveRects();
            return;
          }
        }

        layoutJournalsOnShelf(shelfId);
        showToast("Grup buku jurnal harus diletakkan di atas papan rak");
      }

      function onCancel() {
        cleanup();
        groupEls.forEach((el) => {
          el.classList.remove("dragging");
          el.style.transform = "";
        });
        highlightShelfTarget(null);
        layoutJournalsOnShelf(shelfId);
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function createJournalElement(item) {
    const card = document.createElement("div");
    card.className = "card card--journal";
    card.dataset.id = item.id;
    card.dataset.color = item.color || "burgundy";

    const pagesCount = Array.isArray(item.pages) ? item.pages.length : 1;
    const lockedLabel = item.passwordHash ? " 🔒" : "";
    card.title = `${item.title || "Jurnal"} — ${pagesCount} hal.${lockedLabel}`;

    const tooltip = document.createElement("div");
    tooltip.className = "journal-hover-tooltip";
    tooltip.textContent = `${item.title || "Jurnal"}${lockedLabel} · ${pagesCount} hal.`;
    card.appendChild(tooltip);

    const spine = document.createElement("div");
    spine.className = "journal-spine";

    if (item.color === "guide") {
      const badge = document.createElement("span");
      badge.className = "journal-spine-guide-badge";
      badge.textContent = "📖";
      spine.appendChild(badge);
    }

    const titleSpan = document.createElement("span");
    titleSpan.className = "journal-spine-title";
    titleSpan.textContent = item.title || "Jurnal";
    spine.appendChild(titleSpan);

    if (item.passwordHash) {
      const lock = document.createElement("span");
      lock.className = "journal-spine-lock";
      lock.textContent = "🔒";
      spine.appendChild(lock);
    }

    card.appendChild(spine);
    attachJournalDrag(card, item);
    return card;
  }

  function computeJournalInsertOrder(targetShelfId, draggedId, centerX) {
    const siblings = getSortedJournalsOnShelf(targetShelfId).filter((b) => b.id !== draggedId);
    let insertIdx = siblings.length;
    for (let i = 0; i < siblings.length; i++) {
      const sibEl = sceneLayerEl.querySelector(`.card--journal[data-id="${siblings[i].id}"]`);
      if (!sibEl) continue;
      const left = parseFloat(sibEl.style.left) || 0;
      const width = parseFloat(sibEl.style.width) || 22;
      if (centerX < left + width * 0.5) {
        insertIdx = i;
        break;
      }
    }
    return { siblings, insertIdx };
  }

  function attachJournalDrag(cardEl, item) {
    cardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(cardEl.style.left) || 0;
      const origTop = parseFloat(cardEl.style.top) || 0;
      const { width, height } = getJournalDimensions(item);

      let isDragging = false;
      let candidateShelf = null;

      try { cardEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          cardEl.classList.add("dragging");
        }
        if (!isDragging) return;

        const newLeft = origLeft + dx;
        const newTop = origTop + dy;
        cardEl.style.left = `${newLeft}px`;
        cardEl.style.top = `${newTop}px`;

        const centerX = newLeft + width * 0.5;
        const bottomY = newTop + height;
        candidateShelf = findClosestShelfForItem(centerX, bottomY);
        highlightShelfTarget(candidateShelf ? candidateShelf.shelfId : null);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp(upEv) {
        cleanup();
        try {
          if (cardEl.hasPointerCapture(e.pointerId)) cardEl.releasePointerCapture(e.pointerId);
        } catch (_) {}

        if (!isDragging) {
          openJournalFromUI(item.id);
          return;
        }

        const finalLeft = origLeft + (upEv.clientX - startX);
        const finalCenterX = finalLeft + width * 0.5;
        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);

        if (candidateShelf) {
          const oldShelfId = item.shelfId;
          const newShelfId = candidateShelf.shelfId;
          const targetShelf = board.items.find((it) => it.id === newShelfId && it.type === "shelf");
          const { siblings, insertIdx } = computeJournalInsertOrder(newShelfId, item.id, finalCenterX);

          // Jika dilepas di rak yang sama tetapi jauh dari deretan buku lain, geser seluruh grup ke posisi baru tersebut!
          if (oldShelfId === newShelfId && targetShelf && siblings.length > 0) {
            const firstSibEl = sceneLayerEl.querySelector(`.card--journal[data-id="${siblings[0].id}"]`);
            const lastSibEl = sceneLayerEl.querySelector(`.card--journal[data-id="${siblings[siblings.length - 1].id}"]`);
            const groupMinX = firstSibEl ? parseFloat(firstSibEl.style.left) || 0 : 0;
            const groupMaxX = lastSibEl
              ? (parseFloat(lastSibEl.style.left) || 0) + (parseFloat(lastSibEl.style.width) || 24)
              : 0;
            if (finalCenterX < groupMinX - 30 || finalCenterX > groupMaxX + 30) {
              const shelfLeft = targetShelf.slot.col * cellSize;
              const shelfW = targetShelf.span.w * cellSize;
              const totalW = getJournalGroupTotalWidth(getSortedJournalsOnShelf(newShelfId));
              targetShelf.journalOffset = Math.max(
                0.02,
                Math.min(0.95, (finalCenterX - totalW * 0.5 - shelfLeft) / Math.max(1, shelfW))
              );
              layoutJournalsOnShelf(newShelfId);
              saveBoardData();
              syncInteractiveRects();
              return;
            }
          } else if (targetShelf && siblings.length === 0) {
            // Jika buku ini satu-satunya di rak tujuan, tempatkan tepat di posisi jatuh
            const shelfLeft = targetShelf.slot.col * cellSize;
            const shelfW = targetShelf.span.w * cellSize;
            targetShelf.journalOffset = Math.max(
              0.02,
              Math.min(0.95, (finalLeft - shelfLeft) / Math.max(1, shelfW))
            );
          }

          item.shelfId = newShelfId;
          siblings.splice(insertIdx, 0, item);
          siblings.forEach((b, idx) => {
            b.shelfOrder = idx;
          });

          if (oldShelfId && oldShelfId !== newShelfId) {
            layoutJournalsOnShelf(oldShelfId);
          }
          layoutJournalsOnShelf(newShelfId);
          saveBoardData();
          syncInteractiveRects();
        } else {
          cardEl.classList.add("snap-back");
          layoutJournalsOnShelf(item.shelfId);
          setTimeout(() => cardEl.classList.remove("snap-back"), 200);
          showToast("Buku jurnal wajib diletakkan di atas papan rak");
        }
      }

      function onCancel() {
        cleanup();
        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);
        layoutJournalsOnShelf(item.shelfId);
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  // Create Journal Modal
  function selectJournalCreateColor(color) {
    journalCreateColor = color;
    journalCreateColorBtns.forEach((b) => b.classList.toggle("selected", b.dataset.jcolor === color));
  }

  function openCreateJournalModal() {
    const hasShelf = board.items.some((it) => it.type === "shelf");
    if (!hasShelf) {
      showToast("Tambahkan papan rak kayu terlebih dahulu untuk menaruh buku jurnal");
      return;
    }
    journalCreateNameEl.value = "";
    journalCreatePwEl.value = "";
    selectJournalCreateColor("burgundy");
    journalCreateBackdropEl.classList.remove("hidden");
    journalCreateNameEl.focus();
  }

  function closeCreateJournalModal() {
    journalCreateBackdropEl.classList.add("hidden");
    maybeAutoReturnToWallpaper();
  }

  async function handleCreateJournalSubmit(e) {
    e.preventDefault();
    const title = journalCreateNameEl.value.trim();
    if (!title) return;

    const shelves = board.items.filter((it) => it.type === "shelf");
    if (shelves.length === 0) {
      closeCreateJournalModal();
      return;
    }
    const shelfWithBooks = shelves.find((sh) =>
      board.items.some((it) => it.type === "journal" && it.shelfId === sh.id)
    );
    const targetShelf = shelfWithBooks || shelves[0];
    const nextOrder = getSortedJournalsOnShelf(targetShelf.id).length;

    const rawPw = journalCreatePwEl.value;
    const passwordHash = rawPw ? await hashPassword(rawPw) : undefined;
    const todayLabel = new Date().toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

    const newBook = {
      id: generateId("j"),
      type: "journal",
      title,
      color: journalCreateColor,
      pages: [
        {
          id: generateId("pg"),
          title: todayLabel,
          content: "",
          updatedAt: todayLabel,
        },
      ],
      shelfId: targetShelf.id,
      shelfOrder: nextOrder,
      slot: { col: 0, row: 0 },
      span: { w: 1, h: 2 },
    };
    if (passwordHash) {
      newBook.passwordHash = passwordHash;
    }

    board.items.push(newBook);
    journalCreateBackdropEl.classList.add("hidden");
    renderBoard(false);
    saveBoardData();
    openJournalReader(newBook.id);
  }

  // Open Journal (with password check if locked)
  async function openJournalFromUI(journalId) {
    const book = board.items.find((it) => it.id === journalId && it.type === "journal");
    if (!book) return;

    if (hasTauri() && !IS_OVERLAY) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "journal", journalId: book.id },
      }).catch(() => {});
    } else {
      proceedOpenJournal(book);
    }
  }

  function proceedOpenJournal(book) {
    if (book.passwordHash) {
      pendingUnlockJournalId = book.id;
      journalLockDescEl.textContent = `Masukkan password untuk membuka "${book.title || "Jurnal"}".`;
      journalLockInputEl.value = "";
      journalLockErrorEl.classList.add("hidden");
      journalLockBackdropEl.classList.remove("hidden");
      journalLockInputEl.focus();
    } else {
      openJournalReader(book.id);
    }
  }

  function closeJournalLockModal() {
    journalLockBackdropEl.classList.add("hidden");
    pendingUnlockJournalId = null;
    maybeAutoReturnToWallpaper();
  }

  async function handleJournalUnlockSubmit(e) {
    e.preventDefault();
    const book = board.items.find((it) => it.id === pendingUnlockJournalId && it.type === "journal");
    if (!book) {
      closeJournalLockModal();
      return;
    }
    const candidateHash = await hashPassword(journalLockInputEl.value);
    if (candidateHash === book.passwordHash) {
      journalLockBackdropEl.classList.add("hidden");
      pendingUnlockJournalId = null;
      openJournalReader(book.id);
    } else {
      journalLockErrorEl.classList.remove("hidden");
      journalLockInputEl.select();
    }
  }

  // Open Hardcover 2-Page Book Reader with 3D Page-Flip
  function openJournalReader(journalId) {
    const book = board.items.find((it) => it.id === journalId && it.type === "journal");
    if (!book) return;
    if (!Array.isArray(book.pages) || book.pages.length === 0) {
      book.pages = [{ id: generateId("pg"), title: "Halaman 1", content: "", updatedAt: "" }];
    }
    activeJournalId = book.id;
    activeSpreadIndex = 0;
    journalPwBarEl.classList.add("hidden");
    renderJournalReader();
    journalReaderBackdropEl.classList.remove("hidden");
    pageLeftContentEl.focus();
  }

  function closeJournalReader() {
    clearTimeout(journalSaveTimer);
    journalReaderBackdropEl.classList.add("hidden");
    journalPwBarEl.classList.add("hidden");
    activeJournalId = null;
    renderBoard(false);
    saveBoardData();
    maybeAutoReturnToWallpaper();
  }

  function getActiveJournal() {
    return board.items.find((it) => it.id === activeJournalId && it.type === "journal") || null;
  }

  function updateBookWordCount(book) {
    let words = 0;
    for (const p of book.pages) {
      if (p.content && p.content.trim()) {
        words += p.content.trim().split(/\s+/).length;
      }
    }
    journalWordCountEl.textContent = `${words} kata total`;
  }

  let isFlippingBook = false;

  function fillFlipFace(titleEl, contentEl, numEl, pageObj, pageNumber) {
    titleEl.textContent = pageObj ? pageObj.title || "" : "";
    contentEl.textContent = pageObj ? pageObj.content || "" : "";
    numEl.textContent = pageObj ? `Hal. ${pageNumber}` : "";
  }

  function renderRightPageOnly(book, rightIdx) {
    const pages = book.pages;
    const rightPage = pages[rightIdx] || null;
    if (rightPage) {
      pageRightEditorEl.classList.remove("hidden");
      pageRightBlankEl.classList.add("hidden");
      pageRightTitleEl.value = rightPage.title || "";
      pageRightContentEl.value = rightPage.content || "";
      pageRightNumEl.textContent = `Hal. ${rightIdx + 1}`;
      pageRightDelBtn.style.visibility = pages.length > 1 ? "visible" : "hidden";
    } else {
      pageRightEditorEl.classList.add("hidden");
      pageRightBlankEl.classList.remove("hidden");
      pageRightNumEl.textContent = "";
    }
  }

  function renderLeftPageOnly(book, leftIdx) {
    const pages = book.pages;
    const leftPage = pages[leftIdx] || null;
    pageLeftTitleEl.value = leftPage ? leftPage.title || "" : "";
    pageLeftContentEl.value = leftPage ? leftPage.content || "" : "";
    pageLeftNumEl.textContent = leftPage ? `Hal. ${leftIdx + 1}` : "";
    pageLeftDelBtn.style.visibility = pages.length > 1 ? "visible" : "hidden";
  }

  function animateBookSpreadTransition(book, fromSpread, toSpread, onDone) {
    if (isFlippingBook) return;
    isFlippingBook = true;
    const isNext = toSpread > fromSpread;

    if (isNext) {
      // Lembar kanan saat ini terangkat (front) dan mendarat menjadi lembar kiri baru (back)
      const oldRightIdx = fromSpread * 2 + 1;
      const newLeftIdx = toSpread * 2;
      const newRightIdx = toSpread * 2 + 1;
      fillFlipFace(flipFrontTitleEl, flipFrontContentEl, flipFrontNumEl, book.pages[oldRightIdx], oldRightIdx + 1);
      fillFlipFace(flipBackTitleEl, flipBackContentEl, flipBackNumEl, book.pages[newLeftIdx], newLeftIdx + 1);
      // Halaman kanan baru langsung terlihat di balik lembar yang terangkat!
      renderRightPageOnly(book, newRightIdx);
    } else {
      // Lembar kiri saat ini terangkat (front) dan mendarat menjadi lembar kanan baru (back)
      const oldLeftIdx = fromSpread * 2;
      const newLeftIdx = toSpread * 2;
      const newRightIdx = toSpread * 2 + 1;
      fillFlipFace(flipFrontTitleEl, flipFrontContentEl, flipFrontNumEl, book.pages[oldLeftIdx], oldLeftIdx + 1);
      fillFlipFace(flipBackTitleEl, flipBackContentEl, flipBackNumEl, book.pages[newRightIdx], newRightIdx + 1);
      // Halaman kiri baru langsung terlihat di balik lembar yang terangkat!
      renderLeftPageOnly(book, newLeftIdx);
    }

    bookFlipSheetEl.classList.remove("flip-next", "flip-prev");
    void bookFlipSheetEl.offsetWidth;
    bookFlipSheetEl.classList.add(isNext ? "flip-next" : "flip-prev");

    activeSpreadIndex = toSpread;

    setTimeout(() => {
      bookFlipSheetEl.classList.remove("flip-next", "flip-prev");
      renderJournalReader();
      isFlippingBook = false;
      if (onDone) onDone();
    }, 500);
  }

  function turnBookSpread(delta) {
    const book = getActiveJournal();
    if (!book || isFlippingBook) return;
    const maxSpread = Math.max(0, Math.floor((book.pages.length - 1) / 2));
    const nextSpread = Math.max(0, Math.min(maxSpread, activeSpreadIndex + delta));
    if (nextSpread === activeSpreadIndex) return;
    animateBookSpreadTransition(book, activeSpreadIndex, nextSpread);
  }

  function addJournalPageAndFlip() {
    const book = getActiveJournal();
    if (!book || isFlippingBook) return;
    const todayLabel = new Date().toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    book.pages.push({
      id: generateId("pg"),
      title: `${todayLabel} (#${book.pages.length + 1})`,
      content: "",
      updatedAt: todayLabel,
    });
    const targetSpread = Math.floor((book.pages.length - 1) / 2);
    if (targetSpread !== activeSpreadIndex) {
      animateBookSpreadTransition(book, activeSpreadIndex, targetSpread, () => {
        if (book.pages.length % 2 === 1) pageLeftContentEl.focus();
        else pageRightContentEl.focus();
      });
    } else {
      renderJournalReader();
      pageRightContentEl.focus();
    }
    layoutJournalsOnShelf(book.shelfId);
    saveBoardData();
  }

  function deleteJournalPageAt(pageIdx) {
    const book = getActiveJournal();
    if (!book || book.pages.length <= 1 || pageIdx < 0 || pageIdx >= book.pages.length) return;
    book.pages.splice(pageIdx, 1);
    const maxSpread = Math.max(0, Math.floor((book.pages.length - 1) / 2));
    activeSpreadIndex = Math.min(activeSpreadIndex, maxSpread);
    renderJournalReader();
    layoutJournalsOnShelf(book.shelfId);
    saveBoardData();
  }

  function renderJournalReader() {
    const book = getActiveJournal();
    if (!book) return;
    const pages = book.pages;
    const maxSpread = Math.max(0, Math.floor((pages.length - 1) / 2));
    activeSpreadIndex = Math.max(0, Math.min(maxSpread, activeSpreadIndex));

    bookModalEl.dataset.color = book.color || "burgundy";
    journalReaderTitleEl.value = book.title || "Jurnal";
    journalReaderLockBadgeEl.classList.toggle("hidden", !book.passwordHash);
    journalBtnPasswordEl.textContent = book.passwordHash ? "🔒 Ubah Kunci" : "🔓 Kunci";

    journalReaderColorBtns.forEach((b) => {
      b.classList.toggle("selected", b.dataset.jcolor === (book.color || "burgundy"));
    });

    const leftIdx = activeSpreadIndex * 2;
    const rightIdx = leftIdx + 1;
    const leftPage = pages[leftIdx];
    const rightPage = pages[rightIdx] || null;

    // Halaman Kiri
    pageLeftTitleEl.value = leftPage ? leftPage.title || "" : "";
    pageLeftContentEl.value = leftPage ? leftPage.content || "" : "";
    pageLeftNumEl.textContent = `Hal. ${leftIdx + 1}`;
    pageLeftDelBtn.style.visibility = pages.length > 1 ? "visible" : "hidden";

    // Halaman Kanan
    if (rightPage) {
      pageRightEditorEl.classList.remove("hidden");
      pageRightBlankEl.classList.add("hidden");
      pageRightTitleEl.value = rightPage.title || "";
      pageRightContentEl.value = rightPage.content || "";
      pageRightNumEl.textContent = `Hal. ${rightIdx + 1}`;
      pageRightDelBtn.style.visibility = pages.length > 1 ? "visible" : "hidden";
    } else {
      pageRightEditorEl.classList.add("hidden");
      pageRightBlankEl.classList.remove("hidden");
      pageRightNumEl.textContent = "";
    }

    bookPrevBtn.disabled = activeSpreadIndex <= 0;
    bookNextBtn.disabled = activeSpreadIndex >= maxSpread;
    journalPagesCountEl.textContent = `${pages.length} Halaman • Lembar ${activeSpreadIndex + 1}/${maxSpread + 1}`;
    updateBookWordCount(book);
  }

  function scheduleJournalAutoSave() {
    clearTimeout(journalSaveTimer);
    journalSaveTimer = setTimeout(() => {
      const book = getActiveJournal();
      if (book) layoutJournalsOnShelf(book.shelfId);
      saveBoardData();
    }, 350);
  }

  function findClosestShelfForItem(centerX, bottomY) {
    let best = null;
    const plankHeight = Math.max(14, Math.min(24, cellSize * 0.42));
    const maxVerticalDist = Math.max(60, cellSize * 2.1);

    for (const shelf of board.items) {
      if (shelf.type !== "shelf") continue;
      const shelfLeft = shelf.slot.col * cellSize;
      const shelfWidth = shelf.span.w * cellSize;
      const shelfRight = shelfLeft + shelfWidth;
      const surfaceY = (shelf.slot.row + 1) * cellSize - cellSize * 0.24 - plankHeight;

      if (centerX >= shelfLeft - cellSize * 0.4 && centerX <= shelfRight + cellSize * 0.4) {
        const dy = Math.abs(bottomY - surfaceY);
        if (dy <= maxVerticalDist) {
          const offset = Math.max(0.08, Math.min(0.92, (centerX - shelfLeft) / Math.max(1, shelfWidth)));
          if (!best || dy < best.dist) {
            best = { shelfId: shelf.id, offset, dist: dy };
          }
        }
      }
    }
    return best;
  }

  function highlightShelfTarget(shelfId) {
    sceneLayerEl.querySelectorAll(".card--shelf").forEach((el) => {
      el.classList.toggle("is-drop-target", Boolean(shelfId && el.dataset.id === shelfId));
    });
  }

  function createShelfElement(item) {
    const shelfCount = board.items.filter((it) => it.type === "shelf").length;
    const sr = getItemPxRect(item);

    const card = document.createElement("div");
    card.className = "card card--shelf";
    card.dataset.id = item.id;
    card.style.left = `${sr.left}px`;
    card.style.top = `${sr.top}px`;
    card.style.width = `${sr.width}px`;
    card.style.height = `${sr.height}px`;
    card.title = "Papan Rak Kayu — drag papan untuk pindah, atau tarik ujung kanan untuk atur panjang";

    const plank = document.createElement("div");
    plank.className = "shelf-plank";

    // Handle drag ujung kanan untuk atur panjang rak secara langsung!
    const resizeHandle = document.createElement("div");
    resizeHandle.className = "shelf-resize-handle";
    resizeHandle.title = "Tarik ke kiri/kanan untuk atur panjang rak";
    resizeHandle.textContent = "⋮";
    plank.appendChild(resizeHandle);

    const bLeft = document.createElement("div");
    bLeft.className = "shelf-bracket shelf-bracket--left";
    const bRight = document.createElement("div");
    bRight.className = "shelf-bracket shelf-bracket--right";

    const actions = document.createElement("div");
    actions.className = "shelf-actions";

    const shrinkBtn = document.createElement("button");
    shrinkBtn.type = "button";
    shrinkBtn.className = "shelf-action-btn";
    shrinkBtn.title = "Perpendek rak";
    shrinkBtn.textContent = "−";
    shrinkBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      resizeShelf(item.id, -1);
    });

    const growBtn = document.createElement("button");
    growBtn.type = "button";
    growBtn.className = "shelf-action-btn";
    growBtn.title = "Perpanjang rak";
    growBtn.textContent = "+";
    growBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      resizeShelf(item.id, 1);
    });

    actions.appendChild(shrinkBtn);
    actions.appendChild(growBtn);

    // Jika hanya ada 1 rak tersisa, rak tidak dapat dihapus (tombol × disembunyikan)
    if (shelfCount > 1) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "shelf-action-btn shelf-action-btn--delete";
      delBtn.title = "Hapus papan rak";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteShelf(item.id);
      });
      actions.appendChild(delBtn);
    }

    card.appendChild(bLeft);
    card.appendChild(bRight);
    card.appendChild(plank);
    card.appendChild(actions);

    attachShelfResize(resizeHandle, card, item);
    attachShelfDrag(card, item);
    return card;
  }

  function attachShelfResize(handleEl, cardEl, item) {
    handleEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();

      const startX = e.clientX;
      const origRect = getItemPxRect(item);
      let targetWidth = origRect.width;
      let targetValid = true;

      cardEl.classList.add("dragging");
      document.body.classList.add("is-dragging-grid");
      try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const minW = Math.max(96, Math.round(110 * boardScale));
        const maxW = Math.max(minW, boardW - origRect.left);
        const rawW = origRect.width + dx;
        const snappedW = Math.round(rawW / cellSize) * cellSize;
        targetWidth = Math.max(minW, Math.min(maxW, snappedW));
        targetValid = canPlaceBoxPx(item.id, origRect.left, origRect.top, targetWidth, origRect.height, 24);
        cardEl.style.width = `${targetWidth}px`;
        showDropPreviewPx(origRect.left, origRect.top, targetWidth, origRect.height, targetValid, false);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function finish(commit) {
        cleanup();
        try {
          if (handleEl.hasPointerCapture(e.pointerId)) handleEl.releasePointerCapture(e.pointerId);
        } catch (_) {}
        cardEl.classList.remove("dragging");
        document.body.classList.remove("is-dragging-grid");
        hideDropPreview();

        if (commit && targetValid && Math.abs(targetWidth - origRect.width) > 0.5) {
          setItemBoxFromPx(item, origRect.left, origRect.top, targetWidth, origRect.height);
          item.span.w = Math.max(3, Math.round(targetWidth / cellSize));
          renderBoard(false);
          saveBoardData();
        } else {
          cardEl.style.width = `${origRect.width}px`;
          if (commit && !targetValid) showToast("Ruang tidak cukup untuk ukuran rak ini");
        }
      }

      function onUp() { finish(true); }
      function onCancel() { finish(false); }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function attachShelfDrag(cardEl, item) {
    cardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button, .shelf-resize-handle")) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origRect = getItemPxRect(item);

      let isDragging = false;
      let targetLeft = origRect.left;
      let targetTop = origRect.top;
      let targetValid = true;

      try { cardEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          cardEl.classList.add("dragging");
          document.body.classList.add("is-dragging-grid");
        }
        if (!isDragging) return;

        cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        updateItemsOnShelf(item.id, dx, dy);

        targetLeft = Math.round((origRect.left + dx) / cellSize) * cellSize;
        targetTop = Math.round((origRect.top + dy) / cellSize) * cellSize;
        targetValid = canPlaceBoxPx(item.id, targetLeft, targetTop, origRect.width, origRect.height, 24);
        showDropPreviewPx(targetLeft, targetTop, origRect.width, origRect.height, targetValid, false);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (cardEl.hasPointerCapture(e.pointerId)) cardEl.releasePointerCapture(e.pointerId);
        } catch (_) {}
        if (!isDragging) return;

        document.body.classList.remove("is-dragging-grid");
        hideDropPreview();

        const moved = Math.abs(targetLeft - origRect.left) > 0.5 || Math.abs(targetTop - origRect.top) > 0.5;
        if (targetValid && moved) {
          setItemBoxFromPx(item, targetLeft, targetTop, origRect.width, origRect.height);
          // Terapkan posisi baru selagi .dragging (transition: none) aktif agar rect langsung akurat untuk WH_MOUSE_LL!
          cardEl.style.transform = "";
          cardEl.style.left = `${targetLeft}px`;
          cardEl.style.top = `${targetTop}px`;
          void cardEl.offsetWidth;
          cardEl.classList.remove("dragging");
          updateItemsOnShelf(item.id, 0, 0);
          saveBoardData();
          syncInteractiveRects();
        } else {
          cardEl.classList.remove("dragging");
          cardEl.classList.add("snap-back");
          cardEl.style.transform = "translate3d(0, 0, 0)";
          updateItemsOnShelf(item.id, 0, 0);
          setTimeout(() => {
            cardEl.classList.remove("snap-back");
            cardEl.style.transform = "";
          }, 190);
          if (!targetValid) showToast("Slot rak terisi atau di luar batas grid");
        }
      }

      function onCancel() {
        cleanup();
        document.body.classList.remove("is-dragging-grid");
        cardEl.classList.remove("dragging");
        cardEl.style.transform = "";
        updateItemsOnShelf(item.id, 0, 0);
        hideDropPreview();
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function buildTrashScrapsHtml(entries) {
    if (!entries || entries.length === 0) return "";
    // Tampilkan hingga 10 tumpukan kertas/file yang makin tinggi & padat seiring jumlah sampah
    const slots = [
      { left: 10, bottom: 0, w: 36, h: 12, rot: -16 },
      { left: 48, bottom: 0, w: 38, h: 13, rot: 14 },
      { left: 26, bottom: 2, w: 40, h: 15, rot: -5 },
      { left: 6, bottom: 5, w: 34, h: 14, rot: -24 },
      { left: 56, bottom: 5, w: 34, h: 14, rot: 22 },
      { left: 32, bottom: 7, w: 36, h: 15, rot: 8 },
      { left: 16, bottom: 10, w: 36, h: 14, rot: -12 },
      { left: 44, bottom: 11, w: 36, h: 14, rot: 17 },
      { left: 28, bottom: 14, w: 34, h: 14, rot: -8 },
      { left: 36, bottom: 16, w: 32, h: 13, rot: 11 },
    ];
    const visible = entries.slice(0, slots.length);
    return visible
      .map((entry, idx) => {
        const s = slots[idx];
        const isBoard = entry.item && entry.item.type === "whiteboard";
        const colorVar = `var(--note-${(entry.item && entry.item.color) || "mustard"})`;
        const cls = isBoard ? "trash-scrap trash-scrap--board" : "trash-scrap";
        const bgStyle = isBoard ? "" : `background:${colorVar};`;
        return `<span class="${cls}" style="left:${s.left}%;bottom:${s.bottom}px;width:${s.w}%;height:${s.h}px;transform:rotate(${s.rot}deg);${bgStyle}"></span>`;
      })
      .join("");
  }

  function createCaddyElement(item) {
    const card = document.createElement("div");
    card.className = "card card--caddy";
    card.dataset.id = item.id;
    card.title = "Kotak Alat — Klik untuk tambah Note/To-Do/Tali/Rak & Pengaturan, atau drag ke rak lain";

    card.innerHTML = `
      <div class="caddy-visual">
        <div class="caddy-handle" aria-hidden="true"></div>
        <div class="caddy-items" aria-hidden="true">
          <span class="caddy-prop caddy-prop--pad"></span>
          <span class="caddy-prop caddy-prop--pen"></span>
          <span class="caddy-prop caddy-prop--ruler"></span>
        </div>
        <div class="caddy-box">
          <span class="caddy-label">+ ALAT</span>
        </div>
      </div>
    `;

    positionShelfMountedItem(card, item);
    attachCaddyDrag(card, item);
    return card;
  }

  function attachCaddyDrag(cardEl, item) {
    cardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(cardEl.style.left) || 0;
      const origTop = parseFloat(cardEl.style.top) || 0;
      const itemWidth = Math.max(54, Math.min(86, cellSize * 1.65));
      const itemHeight = Math.max(54, Math.min(84, cellSize * 1.6));

      let isDragging = false;
      let candidateShelf = null;

      try { cardEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          closeCaddyPopover(false);
          cardEl.classList.add("dragging");
        }
        if (!isDragging) return;

        const newLeft = origLeft + dx;
        const newTop = origTop + dy;
        cardEl.style.left = `${newLeft}px`;
        cardEl.style.top = `${newTop}px`;

        const centerX = newLeft + itemWidth * 0.5;
        const bottomY = newTop + itemHeight;
        candidateShelf = findClosestShelfForItem(centerX, bottomY);
        highlightShelfTarget(candidateShelf ? candidateShelf.shelfId : null);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (cardEl.hasPointerCapture(e.pointerId)) cardEl.releasePointerCapture(e.pointerId);
        } catch (_) {}

        if (!isDragging) {
          openCaddyPopoverFromUI(cardEl);
          return;
        }

        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);

        if (candidateShelf) {
          item.shelfId = candidateShelf.shelfId;
          item.shelfOffset = Number(candidateShelf.offset.toFixed(4));
          positionShelfMountedItem(cardEl, item);
          saveBoardData();
          syncInteractiveRects();
        } else {
          cardEl.classList.add("snap-back");
          positionShelfMountedItem(cardEl, item);
          setTimeout(() => cardEl.classList.remove("snap-back"), 200);
          showToast("Kotak alat wajib diletakkan di atas papan rak");
        }
      }

      function onCancel() {
        cleanup();
        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);
        positionShelfMountedItem(cardEl, item);
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function positionCaddyPopover(caddyRectOrEl) {
    const pad = 12;
    const availH = Math.max(200, window.innerHeight - taskbarInsets.top - taskbarInsets.bottom - pad * 2);

    // Ukur dimensi asli popover (termasuk semua item menu terbaru) agar tidak pernah terpotong layar
    const wasHidden = caddyPopoverEl.classList.contains("hidden");
    if (wasHidden) {
      caddyPopoverEl.style.visibility = "hidden";
      caddyPopoverEl.classList.remove("hidden");
    }
    const popW = caddyPopoverEl.offsetWidth || 248;
    const popH = Math.min(availH, caddyPopoverEl.scrollHeight || caddyPopoverEl.offsetHeight || 420);
    if (wasHidden) {
      caddyPopoverEl.classList.add("hidden");
      caddyPopoverEl.style.visibility = "";
    }

    const rect =
      caddyRectOrEl && typeof caddyRectOrEl.getBoundingClientRect === "function"
        ? caddyRectOrEl.getBoundingClientRect()
        : caddyRectOrEl || null;

    let left = window.innerWidth - taskbarInsets.right - popW - pad;
    let top = window.innerHeight - taskbarInsets.bottom - popH - pad;

    if (rect) {
      left = rect.left + rect.width * 0.5 - popW * 0.5;
      // Coba tampilkan di atas Kotak Alat; jika tidak muat, coba di bawah atau geser ke samping
      if (rect.top - popH - 10 >= taskbarInsets.top + pad) {
        top = rect.top - popH - 10;
      } else if (rect.bottom + popH + 10 <= window.innerHeight - taskbarInsets.bottom - pad) {
        top = rect.bottom + 10;
      } else {
        top = Math.max(taskbarInsets.top + pad, window.innerHeight - taskbarInsets.bottom - popH - pad);
      }
    }

    left = Math.max(
      taskbarInsets.left + pad,
      Math.min(window.innerWidth - taskbarInsets.right - popW - pad, left)
    );
    top = Math.max(
      taskbarInsets.top + pad,
      Math.min(window.innerHeight - taskbarInsets.bottom - popH - pad, top)
    );

    caddyPopoverEl.style.left = `${Math.round(left)}px`;
    caddyPopoverEl.style.top = `${Math.round(top)}px`;
  }

  async function openCaddyPopoverFromUI(caddyEl) {
    if (hasTauri() && !IS_OVERLAY) {
      const r = caddyEl ? caddyEl.getBoundingClientRect() : null;
      const rect = r ? { left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom } : null;
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "caddy", rect },
      }).catch(() => {});
      return;
    }

    if (!caddyPopoverEl.classList.contains("hidden")) {
      closeCaddyPopover(true);
      return;
    }
    positionCaddyPopover(caddyEl);
    caddyPopoverEl.classList.remove("hidden");
  }

  function closeCaddyPopover(allowAutoReturn = true) {
    if (caddyPopoverEl.classList.contains("hidden")) return;
    caddyPopoverEl.classList.add("hidden");
    if (allowAutoReturn) {
      maybeAutoReturnToWallpaper();
    }
  }

  function createTrashBinElement(item) {
    const entries = Array.isArray(board.trash) ? board.trash : [];
    const card = document.createElement("div");
    card.className = `card card--trash${entries.length > 0 ? " has-items" : ""}`;
    card.dataset.id = item.id;
    card.title = "Trash Bin — Klik untuk lihat/restore item terhapus, atau drag ke papan rak lain";

    card.innerHTML = `
      <div class="trash-visual">
        <div class="trash-papers" aria-hidden="true">${buildTrashScrapsHtml(entries)}</div>
        <div class="trash-rim" aria-hidden="true"></div>
        <div class="trash-body" aria-hidden="true"></div>
      </div>
    `;

    positionShelfMountedItem(card, item);
    attachTrashBinDrag(card, item);
    return card;
  }

  function attachTrashBinDrag(cardEl, item) {
    cardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(cardEl.style.left) || 0;
      const origTop = parseFloat(cardEl.style.top) || 0;
      const itemWidth = Math.max(48, Math.min(76, cellSize * 1.45));
      const itemHeight = Math.max(54, Math.min(84, cellSize * 1.6));

      let isDragging = false;
      let candidateShelf = null;

      try { cardEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          cardEl.classList.add("dragging");
        }
        if (!isDragging) return;

        const newLeft = origLeft + dx;
        const newTop = origTop + dy;
        cardEl.style.left = `${newLeft}px`;
        cardEl.style.top = `${newTop}px`;

        const centerX = newLeft + itemWidth * 0.5;
        const bottomY = newTop + itemHeight;
        candidateShelf = findClosestShelfForItem(centerX, bottomY);
        highlightShelfTarget(candidateShelf ? candidateShelf.shelfId : null);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (cardEl.hasPointerCapture(e.pointerId)) cardEl.releasePointerCapture(e.pointerId);
        } catch (_) {}

        if (!isDragging) {
          // Klik Trash Bin => buka modal Trash Bin (auto Edit Mode jika di Wallpaper Mode)
          openTrashModalFromUI();
          return;
        }

        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);

        if (candidateShelf) {
          item.shelfId = candidateShelf.shelfId;
          item.shelfOffset = Number(candidateShelf.offset.toFixed(4));
          positionShelfMountedItem(cardEl, item);
          saveBoardData();
          syncInteractiveRects();
        } else {
          cardEl.classList.add("snap-back");
          positionShelfMountedItem(cardEl, item);
          setTimeout(() => cardEl.classList.remove("snap-back"), 200);
          showToast("Trash bin wajib diletakkan di atas papan rak");
        }
      }

      function onCancel() {
        cleanup();
        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);
        positionShelfMountedItem(cardEl, item);
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function addNewShelf() {
    const w = Math.min(8, Math.max(4, Math.floor(board.grid.cols * 0.25)));
    const free = findFirstFreeShelfSlot(w);
    if (!free) {
      showToast("Tidak ada slot kosong untuk papan rak baru");
      return;
    }
    board.items.push({
      id: generateId("sh"),
      type: "shelf",
      slot: free,
      span: { w, h: 1 },
    });
    renderBoard(false);
    saveBoardData();
    showToast("Papan rak kayu ditambahkan — drag untuk atur posisi");
  }

  function resizeShelf(shelfId, delta) {
    const shelf = board.items.find((it) => it.id === shelfId && it.type === "shelf");
    if (!shelf) return;
    const nextW = Math.max(3, Math.min(Math.min(18, board.grid.cols), shelf.span.w + delta));
    if (nextW === shelf.span.w) return;
    let nextCol = shelf.slot.col;
    if (nextCol + nextW > board.grid.cols) {
      nextCol = board.grid.cols - nextW;
    }
    if (!canPlaceShelf(shelf.id, nextCol, shelf.slot.row, nextW)) {
      showToast("Tidak cukup ruang untuk memperpanjang rak");
      return;
    }
    shelf.slot.col = nextCol;
    shelf.span.w = nextW;
    renderBoard(false);
    saveBoardData();
  }

  function deleteShelf(shelfId) {
    const otherShelves = board.items.filter((it) => it.type === "shelf" && it.id !== shelfId);
    // Jika hanya tersisa 1 rak, rak tidak dapat dihapus
    if (otherShelves.length === 0) {
      showToast("Minimal harus ada 1 papan rak di pegboard");
      return;
    }

    const mounted = board.items.filter((it) => it.shelfId === shelfId);
    if (mounted.length > 0) {
      const fallbackShelf = otherShelves[0];
      mounted.forEach((it) => {
        it.shelfId = fallbackShelf.id;
        it.shelfOffset = 0.5;
      });
      showToast("Barang di atas rak dipindahkan ke papan rak lain");
    }

    board.items = board.items.filter((it) => it.id !== shelfId);
    renderBoard(false);
    saveBoardData();
  }

  /* =========================================================
     GOOGLE CALENDAR & MEET WIDGET
     ========================================================= */
  const nowDate = new Date();
  let googleAuth = { connected: false, hasCredentials: false };
  let calViewYear = nowDate.getFullYear();
  let calViewMonth = nowDate.getMonth() + 1; // 1..12
  let calSelectedDate = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(nowDate.getDate()).padStart(2, "0")}`; // Default hari ini; null = semua mendatang
  let calEvents = [];
  let calLoading = false;
  let calAgendaExpanded = false;

  const MONTH_NAMES_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];

  function toYmd(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function eventDateKey(ev) {
    if (!ev || !ev.start) return "";
    if (ev.allDay || ev.start.length === 10) return ev.start.slice(0, 10);
    const d = new Date(ev.start);
    return Number.isNaN(d.getTime()) ? ev.start.slice(0, 10) : toYmd(d);
  }

  function formatEventStartShort(ev) {
    if (ev.allDay) return "All day";
    const s = new Date(ev.start);
    if (Number.isNaN(s.getTime())) return "";
    return `${String(s.getHours()).padStart(2, "0")}:${String(s.getMinutes()).padStart(2, "0")}`;
  }

  function formatEventTime(ev) {
    if (ev.allDay) return "Sepanjang hari";
    const s = new Date(ev.start);
    const e = new Date(ev.end);
    if (Number.isNaN(s.getTime())) return "";
    const fmt = (dt) =>
      `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
    return Number.isNaN(e.getTime()) ? fmt(s) : `${fmt(s)} – ${fmt(e)}`;
  }

  function syncGoogleAuthUI() {
    if (!googleStatusTextEl) return;
    if (googleAuth.connected) {
      googleStatusTextEl.textContent = "Terhubung ✓";
      btnGoogleConnect.classList.add("hidden");
      btnGoogleSync.classList.remove("hidden");
      btnGoogleDisconnect.classList.remove("hidden");
    } else {
      googleStatusTextEl.textContent = googleAuth.hasCredentials
        ? "Belum terhubung"
        : "Kredensial tidak ditemukan";
      btnGoogleConnect.classList.remove("hidden");
      btnGoogleConnect.disabled = !googleAuth.hasCredentials;
      btnGoogleSync.classList.add("hidden");
      btnGoogleDisconnect.classList.add("hidden");
    }
  }

  async function refreshGoogleAuthStatus() {
    if (!hasTauri()) return;
    try {
      googleAuth = await window.__TAURI__.core.invoke("google_auth_status");
      syncGoogleAuthUI();
    } catch (_) {}
  }

  async function startGoogleLogin() {
    if (!hasTauri()) return;
    showToast("Membuka browser untuk login Google Calendar...");
    btnGoogleConnect.disabled = true;
    try {
      googleAuth = await window.__TAURI__.core.invoke("google_login");
      syncGoogleAuthUI();
      showToast("Google Calendar berhasil terhubung!");
      await fetchCalendarMonthEvents(false);
    } catch (err) {
      showToast(`Login Google gagal: ${err}`);
    } finally {
      btnGoogleConnect.disabled = false;
    }
  }

  async function disconnectGoogle() {
    if (!hasTauri()) return;
    try {
      googleAuth = await window.__TAURI__.core.invoke("google_logout");
      calEvents = [];
      syncGoogleAuthUI();
      if (!IS_OVERLAY) renderBoard(false);
      showToast("Akun Google diputuskan");
    } catch (err) {
      showToast(`Gagal memutus akun: ${err}`);
    }
  }

  async function fetchCalendarMonthEvents(showFeedback = false) {
    if (!hasTauri() || !googleAuth.connected) return;
    calLoading = true;
    try {
      const list = await window.__TAURI__.core.invoke("fetch_calendar_events", {
        year: calViewYear,
        month: calViewMonth,
      });
      calEvents = Array.isArray(list) ? list : [];
      if (!IS_OVERLAY) renderBoard(false);
      if (showFeedback) showToast(`Kalender disinkronkan (${calEvents.length} acara)`);
    } catch (err) {
      console.error("fetch_calendar_events gagal:", err);
      if (showFeedback) showToast(`Gagal sync kalender: ${err}`);
    } finally {
      calLoading = false;
    }
  }

  function syncCaddyUniqueMenuStates() {
    if (!board) return;
    const checks = [
      [btnAddCalendar, "calendar"],
      [btnAddPlayer, "player"],
      [btnAddClock, "clock"],
      [btnAddVault, "vault"],
    ];
    for (const [btn, itemType] of checks) {
      if (!btn) continue;
      const exists = board.items.some((it) => it.type === itemType);
      btn.classList.toggle("is-installed", exists);
      let tag = btn.querySelector(".caddy-unique-tag");
      if (exists && !tag) {
        tag = document.createElement("span");
        tag.className = "caddy-unique-tag";
        tag.textContent = "✓ Ada";
        btn.appendChild(tag);
      } else if (!exists && tag) {
        tag.remove();
      }
    }
  }

  function addNewCalendarWidget() {
    if (board.items.some((it) => it.type === "calendar")) {
      showToast("Kalender sudah ada di pegboard (maksimal 1)");
      return;
    }
    const { w, h } = computeCalendarModeSpan("month");
    const free = findFirstFreeWhiteboardSlot(w, h);
    if (!free) {
      showToast(`Tidak ada slot kosong ${w}×${h} untuk widget kalender`);
      return;
    }
    board.items.push({
      id: generateId("cal"),
      type: "calendar",
      title: "Kalender",
      calendarMode: "month",
      slot: free,
      span: { w, h },
    });
    renderBoard(false);
    saveBoardData();
    if (googleAuth.connected) {
      fetchCalendarMonthEvents(false);
    }
  }

  function computeCalendarModeSpan(mode) {
    const cs = Math.max(20, cellSize || 32);
    const fullW = Math.max(9, Math.min(14, Math.round(board.grid.cols * 0.24)));
    const minMonthH = Math.ceil(430 / cs);
    const fullH = Math.max(12, Math.min(20, Math.max(minMonthH, Math.round(board.grid.rows * 0.50))));
    if (mode === "week") {
      return { w: fullW, h: Math.max(8, Math.round(fullH * 0.68)) };
    }
    if (mode === "today") {
      return { w: Math.max(8, Math.round(fullW * 0.85)), h: Math.max(7, Math.round(fullH * 0.62)) };
    }
    return { w: fullW, h: fullH };
  }

  const DAY_NAMES_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

  function shiftSelectedCalendarDays(deltaDays) {
    const baseStr = calSelectedDate || toYmd(new Date());
    const [y, m, d] = baseStr.split("-").map(Number);
    const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
    const prevY = calViewYear;
    const prevM = calViewMonth;
    calViewYear = dt.getFullYear();
    calViewMonth = dt.getMonth() + 1;
    calSelectedDate = toYmd(dt);
    renderBoard(false);
    if (calViewYear !== prevY || calViewMonth !== prevM) {
      fetchCalendarMonthEvents(false);
    }
  }

  const CAL_MARKER_RING_SVG =
    '<svg class="cal-marker-ring" viewBox="0 0 42 32" preserveAspectRatio="none" aria-hidden="true"><path d="M23 3.2C11.4 2.4 3.2 8.8 3.6 16.4c.4 7.8 9.2 12.6 19.6 12.2 9.8-.4 16.4-6.2 15.8-13.4-.6-6.9-7.8-11.2-17.8-10.6-3.2.2-6.1.9-8.3 2.1"/></svg>';

  function openCalNoteModalFromUI(calId, dateYmd, noteId = null) {
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "cal-note", calId, date: dateYmd, noteId } })
        .catch(() => {});
    } else {
      openCalNoteModal(calId, dateYmd, noteId);
    }
  }

  function openCalNoteModal(calId, dateYmd, noteId = null) {
    const cal = board.items.find((it) => it.id === calId && it.type === "calendar")
      || board.items.find((it) => it.type === "calendar");
    if (!cal) {
      maybeAutoReturnToWallpaper();
      return;
    }
    const notes = Array.isArray(cal.calendarNotes) ? cal.calendarNotes : [];
    const existing = noteId ? notes.find((n) => n.id === noteId) : null;
    calNoteModalState = {
      calId: cal.id,
      noteId: existing ? existing.id : null,
    };
    if (calNoteTitleEl) {
      calNoteTitleEl.textContent = existing ? "📝 Edit Catatan Tanggal" : "📝 Tambah Catatan Tanggal";
    }
    if (calNoteDateEl) {
      calNoteDateEl.value = (existing && existing.date) || dateYmd || toYmd(new Date());
    }
    if (calNoteTextEl) {
      calNoteTextEl.value = (existing && existing.text) || "";
    }
    if (calNoteReminderEl) {
      calNoteReminderEl.checked = Boolean(existing && existing.reminder);
    }
    if (calNoteTimeEl) {
      calNoteTimeEl.value = (existing && existing.time) || "09:00";
    }
    if (calNoteDeleteBtn) {
      calNoteDeleteBtn.classList.toggle("hidden", !existing);
    }
    if (calNoteBackdropEl) calNoteBackdropEl.classList.remove("hidden");
    if (calNoteTextEl) calNoteTextEl.focus();
  }

  function closeCalNoteModal() {
    if (calNoteBackdropEl) calNoteBackdropEl.classList.add("hidden");
    calNoteModalState = null;
    maybeAutoReturnToWallpaper();
  }

  function handleCalNoteSubmit(e) {
    e.preventDefault();
    if (!calNoteModalState) return;
    const cal = board.items.find((it) => it.id === calNoteModalState.calId && it.type === "calendar");
    if (!cal) return;
    if (!Array.isArray(cal.calendarNotes)) cal.calendarNotes = [];

    const date = (calNoteDateEl && calNoteDateEl.value) || toYmd(new Date());
    const text = (calNoteTextEl && calNoteTextEl.value.trim()) || "";
    const reminder = Boolean(calNoteReminderEl && calNoteReminderEl.checked);
    const time = reminder && calNoteTimeEl && calNoteTimeEl.value ? calNoteTimeEl.value : undefined;
    if (!text) return;

    if (calNoteModalState.noteId) {
      const existing = cal.calendarNotes.find((n) => n.id === calNoteModalState.noteId);
      if (existing) {
        existing.date = date;
        existing.text = text;
        existing.reminder = reminder;
        existing.time = time;
      }
    } else {
      cal.calendarNotes.push({
        id: generateId("cn"),
        date,
        text,
        time,
        reminder,
        done: false,
      });
    }
    calSelectedDate = date;
    closeCalNoteModal();
    renderBoard(false);
    saveBoardData();
    showToast(reminder && time ? `📝 Catatan ${date} disimpan (🔔 ${time})` : `📝 Catatan ${date} disimpan`);
  }

  function deleteCalNoteById(calId, noteId) {
    const cal = board.items.find((it) => it.id === calId && it.type === "calendar");
    if (!cal || !Array.isArray(cal.calendarNotes)) return;
    cal.calendarNotes = cal.calendarNotes.filter((n) => n.id !== noteId);
    renderBoard(false);
    saveBoardData();
    showToast("Catatan tanggal dihapus");
  }

  function checkCalendarNoteReminders() {
    if (IS_OVERLAY || !board) return;
    const now = new Date();
    const todayYmd = toYmd(now);
    const hmStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    for (const item of board.items) {
      if (item.type !== "calendar" || !Array.isArray(item.calendarNotes)) continue;
      for (const note of item.calendarNotes) {
        if (!note.reminder || !note.time || note.done) continue;
        if (note.date !== todayYmd || note.time !== hmStr) continue;
        const fireKey = `${note.id}:${todayYmd}:${hmStr}`;
        if (calNoteFiredKeys.has(fireKey)) continue;
        calNoteFiredKeys.add(fireKey);
        playFlipClockChime();
        showFloatingAlertPopup({
          icon: "📅",
          title: "Pengingat Kalender",
          desc: note.text || "Catatan Kalender",
          time: note.time,
          allowSnooze: true,
        });
      }
    }
  }

  const proactiveCalFiredKeys = new Set();
  const proactiveTodoFiredKeys = new Set();

  function checkProactiveNotchAlerts() {
    if (IS_OVERLAY || !board) return;
    const nowMs = Date.now();

    // 2A. Google Calendar H-5 menit (dengan tombol 1-klik Join Meet)
    if (Array.isArray(calEvents) && calEvents.length > 0) {
      for (const ev of calEvents) {
        if (!ev || ev.allDay || !ev.start) continue;
        const startMs = Date.parse(ev.start);
        if (!Number.isFinite(startMs)) continue;
        const diffMs = startMs - nowMs;
        if (diffMs > 0 && diffMs <= 5 * 60 * 1000) {
          const fireKey = `${ev.id || ev.summary || "ev"}:${ev.start}`;
          if (proactiveCalFiredKeys.has(fireKey)) continue;
          proactiveCalFiredKeys.add(fireKey);
          const minsLeft = Math.max(1, Math.ceil(diffMs / 60000));
          playFlipClockChime();
          showFloatingAlertPopup({
            icon: "📅",
            title: "Agenda Mendatang",
            time: `${minsLeft} mnt lagi`,
            desc: ev.summary || "Meeting Google Calendar",
            allowSnooze: false,
            stopLabel: "Tutup",
            primaryLabel: ev.meetUrl ? "🔗 Join Meet" : "",
            primaryVariant: "meet",
            primaryAction: ev.meetUrl ? { kind: "open-url", url: ev.meetUrl } : null,
          });
        }
      }
    }

    // 2B. To-Do Due Time Alert (dengan tombol 1-klik Selesai & Snooze 5m)
    for (const item of board.items) {
      if (item.type !== "whiteboard" || !Array.isArray(item.tasks)) continue;
      for (const task of item.tasks) {
        if (!task || task.done || !task.dueAt) continue;
        const dueMs = Date.parse(task.dueAt);
        if (!Number.isFinite(dueMs)) continue;
        const overdueMs = nowMs - dueMs;
        // Hanya tembak dalam jendela 0..2 menit agar task lama yang terlewat tidak spam saat startup
        if (overdueMs >= 0 && overdueMs <= 2 * 60 * 1000) {
          const fireKey = `${task.id}:${task.dueAt}`;
          if (proactiveTodoFiredKeys.has(fireKey)) continue;
          proactiveTodoFiredKeys.add(fireKey);
          playFlipClockChime();
          showFloatingAlertPopup({
            icon: "📌",
            title: "Tenggat To-Do",
            time: "Tenggat",
            desc: task.text || "Tugas jatuh tempo",
            allowSnooze: true,
            snoozeTask: { boardId: item.id, taskId: task.id },
            stopLabel: "Tutup",
            primaryLabel: "✓ Selesai",
            primaryVariant: "done",
            primaryAction: { kind: "complete-task", boardId: item.id, taskId: task.id },
          });
        }
      }
    }
  }

  function createCalendarElement(item) {
    const calMode = item.calendarMode || "month"; // "month" | "week" | "today"
    const cr = getItemPxRect(item);
    const card = document.createElement("article");
    card.className = `card card--calendar${calAgendaExpanded && calMode === "month" ? " is-agenda-expanded" : ""}`;
    card.dataset.id = item.id;
    card.dataset.calMode = calMode;
    card.style.left = `${cr.left}px`;
    card.style.top = `${cr.top}px`;
    card.style.width = `${cr.width}px`;
    card.style.height = `${cr.height}px`;

    const inner = document.createElement("div");
    inner.className = "card-inner";

    // Kawat spiral kuningan + 2 pin samping (Opsi A)
    const spiralBar = document.createElement("div");
    spiralBar.className = "cal-spiral-bar";
    spiralBar.setAttribute("aria-hidden", "true");
    inner.appendChild(spiralBar);

    const paperBody = document.createElement("div");
    paperBody.className = "cal-paper-body";

    // Header (drag handle)
    const header = document.createElement("header");
    header.className = "cal-header";
    header.title = "Drag dari header untuk memindahkan kalender";

    const nav = document.createElement("div");
    nav.className = "cal-month-nav";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "cal-nav-btn";
    prevBtn.title = calMode === "week" ? "Minggu sebelumnya" : calMode === "today" ? "Hari sebelumnya" : "Bulan sebelumnya";
    prevBtn.textContent = "◀";
    prevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (calMode === "week") {
        shiftSelectedCalendarDays(-7);
      } else if (calMode === "today") {
        shiftSelectedCalendarDays(-1);
      } else {
        calViewMonth--;
        if (calViewMonth < 1) {
          calViewMonth = 12;
          calViewYear--;
        }
        renderBoard(false);
        fetchCalendarMonthEvents(false);
      }
    });

    const monthLabel = document.createElement("span");
    monthLabel.className = "cal-month-label";
    monthLabel.textContent = `${SHORT_MONTHS_ID[calViewMonth - 1]} ${calViewYear}`;
    monthLabel.title = `${MONTH_NAMES_ID[calViewMonth - 1]} ${calViewYear}`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "cal-nav-btn";
    nextBtn.title = calMode === "week" ? "Minggu berikutnya" : calMode === "today" ? "Hari berikutnya" : "Bulan berikutnya";
    nextBtn.textContent = "▶";
    nextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (calMode === "week") {
        shiftSelectedCalendarDays(7);
      } else if (calMode === "today") {
        shiftSelectedCalendarDays(1);
      } else {
        calViewMonth++;
        if (calViewMonth > 12) {
          calViewMonth = 1;
          calViewYear++;
        }
        renderBoard(false);
        fetchCalendarMonthEvents(false);
      }
    });

    nav.appendChild(prevBtn);
    nav.appendChild(monthLabel);
    nav.appendChild(nextBtn);

    const actions = document.createElement("div");
    actions.className = "cal-header-actions";

    // Switcher 3 Mode: Full Calendar (Bln), Weekly 7 Hari (7H), Today Event (1H)
    const modeSwitcher = document.createElement("div");
    modeSwitcher.className = "cal-mode-switcher";
    for (const [mKey, mText, mTip] of [
      ["month", "Bln", "Full Calendar (Bulanan)"],
      ["week", "7H", "Weekly Calendar (7 Hari)"],
      ["today", "1H", "Today Event (1 Tanggal)"],
    ]) {
      const mBtn = document.createElement("button");
      mBtn.type = "button";
      mBtn.className = `cal-mode-btn${calMode === mKey ? " is-active" : ""}`;
      mBtn.textContent = mText;
      mBtn.title = mTip;
      mBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        item.calendarMode = mKey;
        const origRect = getItemPxRect(item);
        const cols = Math.max(1, board.grid.cols);
        const rows = Math.max(1, board.grid.rows);
        const fullWCells = Math.max(10, Math.round(cols * 0.25)); // 12 sel pada 48 kolom
        const targetCells = mKey === "month"
          ? { w: fullWCells, h: Math.max(13, Math.round(rows * 0.52)) }
          : mKey === "week"
          ? { w: fullWCells, h: Math.max(9, Math.round(rows * 0.36)) }
          : { w: Math.max(9, Math.round(fullWCells * 0.84)), h: Math.max(8, Math.round(rows * 0.32)) };

        const curWCells = Math.max(8, Math.round(origRect.width / cellSize));
        const curHCells = Math.max(7, Math.round(origRect.height / cellSize));
        const widthCandidates = targetCells.w === curWCells
          ? [targetCells.w]
          : [targetCells.w, curWCells];

        let applied = false;
        for (const wCells of widthCandidates) {
          const minHCells = mKey === "month" ? Math.min(targetCells.h, Math.max(curHCells, 12)) : Math.min(targetCells.h, 7);
          for (let hCells = targetCells.h; hCells >= minHCells; hCells--) {
            const tryW = wCells * cellSize;
            const tryH = hCells * cellSize;
            const c = Math.max(0, Math.min(cols - wCells, Math.round(origRect.left / cellSize)));
            const r = Math.max(0, Math.min(rows - hCells, Math.round(origRect.top / cellSize)));
            const tryL = c * cellSize;
            const tryT = r * cellSize;
            if (canPlaceBoxPx(item.id, tryL, tryT, tryW, tryH, 0)) {
              setItemBoxFromPx(item, tryL, tryT, tryW, tryH);
              item.span.w = wCells;
              item.span.h = hCells;
              applied = true;
              break;
            }
          }
          if (applied) break;
        }
        if (mKey === "today" && !calSelectedDate) {
          calSelectedDate = toYmd(new Date());
        }
        renderBoard(false);
        saveBoardData();
      });
      modeSwitcher.appendChild(mBtn);
    }

    const syncBtn = document.createElement("button");
    syncBtn.type = "button";
    syncBtn.className = "card-action-btn";
    syncBtn.title = "Sync Google Calendar";
    syncBtn.textContent = "↻";
    syncBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (googleAuth.connected) {
        fetchCalendarMonthEvents(true);
      } else {
        startGoogleLogin();
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "card-action-btn card-action-btn--delete";
    delBtn.title = "Hapus widget kalender";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });

    actions.appendChild(modeSwitcher);
    actions.appendChild(syncBtn);
    actions.appendChild(delBtn);

    header.appendChild(nav);
    header.appendChild(actions);

    // Index events per tanggal
    const eventMap = new Map();
    for (const ev of calEvents) {
      const key = eventDateKey(ev);
      if (!key) continue;
      if (!eventMap.has(key)) eventMap.set(key, { count: 0, hasMeet: false });
      const info = eventMap.get(key);
      info.count++;
      if (ev.meetUrl) info.hasMeet = true;
    }

    const todayKey = toYmd(new Date());
    const activeDateStr = calSelectedDate || todayKey;
    const [ay, am, ad] = activeDateStr.split("-").map(Number);
    const activeDateObj = new Date(ay || calViewYear, (am || calViewMonth) - 1, ad || 1);

    // Bagian tampilan tanggal sesuai 3 mode (month | week | today)
    let dateSectionEl = null;

    if (calMode === "today") {
      // Mode 3: Today Event — 1 tanggal besar terpusat ala kalender sobek harian
      const hero = document.createElement("div");
      hero.className = "cal-today-hero";

      const subEl = document.createElement("span");
      subEl.className = "cal-today-hero-sub";
      subEl.textContent = `${DAY_NAMES_ID[activeDateObj.getDay()]} • ${SHORT_MONTHS_ID[activeDateObj.getMonth()]} ${activeDateObj.getFullYear()}`;

      const bigNum = document.createElement("span");
      bigNum.className = "cal-today-hero-num";
      bigNum.textContent = String(activeDateObj.getDate());

      hero.appendChild(subEl);
      hero.appendChild(bigNum);
      dateSectionEl = hero;
    } else {
      // Mode 1 (Full Calendar Bulanan) & Mode 2 (Weekly Calendar 7 Hari)
      const gridWrap = document.createElement("div");
      gridWrap.className = "cal-grid-wrap";

      const weekdays = document.createElement("div");
      weekdays.className = "cal-weekdays";
      ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].forEach((d) => {
        const sp = document.createElement("span");
        sp.textContent = d;
        weekdays.appendChild(sp);
      });

      const daysEl = document.createElement("div");
      daysEl.className = "cal-days";

      let startCellDate;
      let totalCells;
      if (calMode === "week") {
        // 7 hari dalam minggu yang memuat activeDateObj (Min..Sab)
        startCellDate = new Date(
          activeDateObj.getFullYear(),
          activeDateObj.getMonth(),
          activeDateObj.getDate() - activeDateObj.getDay()
        );
        totalCells = 7;
      } else {
        const firstOfMonth = new Date(calViewYear, calViewMonth - 1, 1);
        const startWeekday = firstOfMonth.getDay();
        const daysInMonth = new Date(calViewYear, calViewMonth, 0).getDate();
        startCellDate = new Date(calViewYear, calViewMonth - 1, 1 - startWeekday);
        totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
      }

      for (let i = 0; i < totalCells; i++) {
        const cellDate = new Date(
          startCellDate.getFullYear(),
          startCellDate.getMonth(),
          startCellDate.getDate() + i
        );
        const ymd = toYmd(cellDate);
        const isOther = calMode === "month" && cellDate.getMonth() !== calViewMonth - 1;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cal-day";
        if (isOther) btn.classList.add("is-other-month");
        if (ymd === todayKey) btn.classList.add("is-today");
        if (calSelectedDate === ymd) btn.classList.add("is-selected");

        const numSpan = document.createElement("span");
        numSpan.className = "cal-day-num";
        numSpan.textContent = String(cellDate.getDate());
        const calNotesArr = Array.isArray(item.calendarNotes) ? item.calendarNotes : [];
        const hasManualNote = calNotesArr.some((n) => n.date === ymd);
        if (hasManualNote) {
          btn.classList.add("has-manual-note");
          numSpan.insertAdjacentHTML("beforeend", CAL_MARKER_RING_SVG);
        }
        btn.appendChild(numSpan);

        const dayInfo = eventMap.get(ymd);
        if (dayInfo) {
          const dots = document.createElement("span");
          dots.className = "cal-day-dots";
          const dot = document.createElement("span");
          dot.className = dayInfo.hasMeet ? "cal-dot cal-dot--meet" : "cal-dot";
          dots.appendChild(dot);
          btn.appendChild(dots);
        }

        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          calSelectedDate = calMode === "week" ? ymd : calSelectedDate === ymd ? null : ymd;
          renderBoard(false);
        });

        daysEl.appendChild(btn);
      }

      gridWrap.appendChild(weekdays);
      gridWrap.appendChild(daysEl);
      dateSectionEl = gridWrap;
    }

    const filtered = googleAuth.connected
      ? calSelectedDate
        ? calEvents.filter((ev) => eventDateKey(ev) === calSelectedDate)
        : calEvents.filter((ev) => eventDateKey(ev) >= todayKey)
      : [];

    const allCalNotes = Array.isArray(item.calendarNotes) ? item.calendarNotes : [];
    const filteredNotes = (calSelectedDate
      ? allCalNotes.filter((n) => n.date === calSelectedDate)
      : allCalNotes.filter((n) => n.date >= todayKey)
    ).slice().sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return String(a.time || "99:99").localeCompare(String(b.time || "99:99"));
    });
    const totalAgendaCount = filtered.length + filteredNotes.length;

    // Agenda list (scrollable via WM_MOUSEWHEEL & tombol ▲ ▼)
    const agendaEl = document.createElement("div");
    agendaEl.className = "cal-agenda";
    agendaEl.addEventListener("scroll", () => syncInteractiveRects(), { passive: true });

    // Agenda header dengan garis sobek (perforated tear-line) + mitigasi event banyak
    const agendaHead = document.createElement("div");
    agendaHead.className = "cal-agenda-head";

    const agendaTitleWrap = document.createElement("div");
    agendaTitleWrap.className = "cal-agenda-title-wrap";
    const agendaLabel = document.createElement("span");
    agendaLabel.className = "cal-agenda-title";
    if (calSelectedDate === todayKey) {
      agendaLabel.textContent = "Hari Ini";
    } else if (calSelectedDate) {
      const parts = calSelectedDate.split("-");
      const dNum = Number(parts[2] || 1);
      const mIdx = Math.max(0, Math.min(11, Number(parts[1] || 1) - 1));
      agendaLabel.textContent = `${dNum} ${MONTH_NAMES_ID[mIdx] || ""}`.trim();
    } else {
      agendaLabel.textContent = "Mendatang";
    }
    agendaTitleWrap.appendChild(agendaLabel);

    if (totalAgendaCount > 0) {
      const countPill = document.createElement("span");
      countPill.className = "cal-agenda-count";
      countPill.textContent = String(totalAgendaCount);
      countPill.title = `${totalAgendaCount} agenda`;
      agendaTitleWrap.appendChild(countPill);
    }

    const agendaActions = document.createElement("div");
    agendaActions.className = "cal-agenda-actions";

    const addNoteBtn = document.createElement("button");
    addNoteBtn.type = "button";
    addNoteBtn.className = "cal-add-note-btn";
    addNoteBtn.textContent = "+ Catatan";
    addNoteBtn.title = "Tambah catatan & pengingat pada tanggal ini";
    addNoteBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    addNoteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openCalNoteModalFromUI(item.id, calSelectedDate || todayKey, null);
    });
    agendaActions.appendChild(addNoteBtn);

    if (totalAgendaCount > 2) {
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "cal-mini-btn";
      upBtn.title = "Gulir agenda ke atas";
      upBtn.textContent = "▲";
      upBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        agendaEl.scrollBy({ top: -72, behavior: "smooth" });
      });

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "cal-mini-btn";
      downBtn.title = "Gulir agenda ke bawah";
      downBtn.textContent = "▼";
      downBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        agendaEl.scrollBy({ top: 72, behavior: "smooth" });
      });

      agendaActions.appendChild(upBtn);
      agendaActions.appendChild(downBtn);
    }

    const expandBtn = document.createElement("button");
    expandBtn.type = "button";
    expandBtn.className = `cal-mini-btn${calAgendaExpanded ? " is-active" : ""}`;
    expandBtn.title = calAgendaExpanded
      ? "Tampilkan kembali grid kalender"
      : "Perluas daftar agenda (sembunyikan grid tanggal)";
    expandBtn.textContent = calAgendaExpanded ? "⤡" : "⤢";
    expandBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      calAgendaExpanded = !calAgendaExpanded;
      renderBoard(false);
    });

    const todayBtn = document.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = `cal-today-btn${calSelectedDate === todayKey ? " is-active" : ""}`;
    todayBtn.textContent = "Hari Ini";
    todayBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const now = new Date();
      calViewYear = now.getFullYear();
      calViewMonth = now.getMonth() + 1;
      calSelectedDate = toYmd(now);
      renderBoard(false);
      fetchCalendarMonthEvents(false);
    });

    if (calMode === "month") {
      agendaActions.appendChild(expandBtn);
    }
    agendaActions.appendChild(todayBtn);
    agendaHead.appendChild(agendaTitleWrap);
    agendaHead.appendChild(agendaActions);

    // Render Catatan Manual Lokal untuk tanggal terpilih (tetap jalan walau belum login Google Calendar!)
    for (const note of filteredNotes) {
      const row = document.createElement("div");
      row.className = `cal-event-item cal-event-item--note${note.done ? " is-done" : ""}`;
      row.title = `${note.date}${note.time ? " " + note.time : ""} — ${note.text}`;

      const chk = document.createElement("button");
      chk.type = "button";
      chk.className = "cal-note-check";
      chk.setAttribute("role", "checkbox");
      chk.setAttribute("aria-checked", String(Boolean(note.done)));
      chk.title = note.done ? "Tandai belum selesai" : "Tandai selesai";
      chk.textContent = note.done ? "✓" : "";
      chk.addEventListener("pointerdown", (e) => e.stopPropagation());
      chk.addEventListener("click", (e) => {
        e.stopPropagation();
        note.done = !note.done;
        chk.setAttribute("aria-checked", String(note.done));
        chk.title = note.done ? "Tandai belum selesai" : "Tandai selesai";
        chk.textContent = note.done ? "✓" : "";
        row.classList.toggle("is-done", note.done);
        saveBoardData();
      });

      const info = document.createElement("div");
      info.className = "cal-event-info";

      const datePrefix = !calSelectedDate ? `${note.date.slice(5)} ` : "";
      if ((note.reminder && note.time) || datePrefix) {
        const timeEl = document.createElement("span");
        timeEl.className = "cal-event-time";
        timeEl.textContent = note.reminder && note.time
          ? `${datePrefix}🔔 ${note.time}`
          : datePrefix.trim();
        info.appendChild(timeEl);
      }

      const titleEl = document.createElement("span");
      titleEl.className = "cal-event-title";
      titleEl.textContent = note.text;

      info.appendChild(titleEl);
      info.title = "Klik untuk edit catatan";
      info.addEventListener("click", (e) => {
        e.stopPropagation();
        openCalNoteModalFromUI(item.id, note.date, note.id);
      });

      const actWrap = document.createElement("div");
      actWrap.className = "cal-note-row-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "cal-note-act-btn cal-note-act-btn--edit";
      editBtn.dataset.calId = item.id;
      editBtn.dataset.noteDate = note.date;
      editBtn.dataset.noteId = note.id;
      editBtn.title = "Edit catatan";
      editBtn.textContent = "✎";
      editBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openCalNoteModalFromUI(item.id, note.date, note.id);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "cal-note-act-btn cal-note-act-btn--del";
      delBtn.title = "Hapus catatan";
      delBtn.textContent = "×";
      delBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteCalNoteById(item.id, note.id);
      });

      actWrap.appendChild(editBtn);
      actWrap.appendChild(delBtn);

      row.appendChild(chk);
      row.appendChild(info);
      row.appendChild(actWrap);
      agendaEl.appendChild(row);
    }

    if (!googleAuth.connected) {
      if (filteredNotes.length === 0) {
        const box = document.createElement("div");
        box.className = "cal-connect-box";
        box.innerHTML = `<span>Klik <strong>+ Catatan</strong> untuk catat di tanggal, atau hubungkan Google Calendar.</span>`;
        const connectBtn = document.createElement("button");
        connectBtn.type = "button";
        connectBtn.className = "btn-primary btn-sm";
        connectBtn.textContent = "Hubungkan Google";
        connectBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          startGoogleLogin();
        });
        box.appendChild(connectBtn);
        agendaEl.appendChild(box);
      }
    } else {
      if (filtered.length === 0 && filteredNotes.length === 0) {
        const empty = document.createElement("div");
        empty.className = "cal-empty";
        empty.textContent = calLoading
          ? "Memuat jadwal..."
          : calSelectedDate === todayKey
          ? "Tidak ada agenda hari ini."
          : calSelectedDate
          ? "Tidak ada acara pada tanggal ini."
          : "Tidak ada agenda mendatang di bulan ini.";
        agendaEl.appendChild(empty);
      } else {
        for (const ev of filtered) {
          const row = document.createElement("div");
          row.className = `cal-event-item${ev.meetUrl ? " has-meet" : ""}`;
          row.title = `${formatEventTime(ev)} — ${ev.summary}`;

          const info = document.createElement("div");
          info.className = "cal-event-info";

          const timeEl = document.createElement("span");
          timeEl.className = "cal-event-time";
          const datePrefix = !calSelectedDate ? `${eventDateKey(ev).slice(5)} ` : "";
          timeEl.textContent = `${datePrefix}${formatEventStartShort(ev)}`;

          const titleEl = document.createElement("span");
          titleEl.className = "cal-event-title";
          titleEl.textContent = ev.summary;

          info.appendChild(timeEl);
          info.appendChild(titleEl);
          row.appendChild(info);

          if (ev.meetUrl) {
            const meetBtn = document.createElement("button");
            meetBtn.type = "button";
            meetBtn.className = "cal-meet-btn";
            meetBtn.textContent = "Meet";
            meetBtn.title = `Buka Google Meet: ${ev.meetUrl}`;
            meetBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              if (hasTauri()) {
                window.__TAURI__.core.invoke("open_external_url", { url: ev.meetUrl }).catch(() => {});
              } else {
                window.open(ev.meetUrl, "_blank");
              }
            });
            row.appendChild(meetBtn);
          }

          agendaEl.appendChild(row);
        }
      }
    }

    paperBody.appendChild(header);
    if (dateSectionEl) paperBody.appendChild(dateSectionEl);
    paperBody.appendChild(agendaHead);
    paperBody.appendChild(agendaEl);
    inner.appendChild(paperBody);
    card.appendChild(inner);

    attachWhiteboardDrag(header, card, item);
    return card;
  }

  /* =========================================================
     RETRO WALL VINYL AUDIO PLAYER (Windows SMTC)
     ========================================================= */
  let smtcState = {
    hasSession: false,
    title: "",
    artist: "",
    album: "",
    sourceApp: "",
    isPlaying: false,
    thumbnail: null,
    positionSec: 0,
    durationSec: 0,
    lastUpdatedMs: 0,
  };
  let smtcAnchorMs = Date.now();
  let smtcProgressTimer = null;

  function formatMmSs(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return "0:00";
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function getRealtimePositionSec() {
    if (!smtcState.hasSession) return 0;
    const base = smtcState.positionSec || 0;
    if (!smtcState.isPlaying) return base;
    const elapsed = Math.max(0, (Date.now() - smtcAnchorMs) / 1000);
    const cur = base + elapsed;
    return smtcState.durationSec > 0 ? Math.min(smtcState.durationSec, cur) : cur;
  }

  function updatePlayerProgressDOM(card) {
    if (!card) return;
    const curSec = getRealtimePositionSec();
    const durSec = smtcState.hasSession ? smtcState.durationSec || 0 : 0;
    const pct = durSec > 0 ? Math.max(0, Math.min(100, (curSec / durSec) * 100)) : 0;

    const fillEl = card.querySelector(".player-progress-fill");
    const knobEl = card.querySelector(".player-progress-knob");
    const curEl = card.querySelector(".player-time--cur");
    const durEl = card.querySelector(".player-time--dur");
    if (fillEl) fillEl.style.width = `${pct.toFixed(1)}%`;
    if (knobEl) knobEl.style.left = `${pct.toFixed(1)}%`;
    if (curEl) curEl.textContent = formatMmSs(curSec);
    if (durEl) durEl.textContent = formatMmSs(durSec);

    // Pin (tonearm) mulai di bagian dalam piringan (36deg), bergeser ke luar (13deg) seiring durasi, lalu terlepas (-3deg)
    const tonearmEl = card.querySelector(".player-tonearm");
    if (tonearmEl) {
      const isPlaying = Boolean(smtcState.hasSession && smtcState.isPlaying);
      let deg = -3;
      if (isPlaying) {
        if (durSec > 0) {
          if (pct >= 99) {
            deg = -3;
          } else {
            const t = Math.max(0, Math.min(1, pct / 98));
            deg = 36 - t * 23;
          }
        } else {
          deg = 28;
        }
      }
      tonearmEl.style.setProperty("--arm-deg", `${deg.toFixed(1)}deg`);
    }
  }

  function syncSmtcProgressTimer() {
    if (IS_OVERLAY) return;
    const shouldTick = Boolean(smtcState.hasSession && smtcState.isPlaying);
    if (shouldTick && !smtcProgressTimer) {
      smtcProgressTimer = setInterval(() => {
        if (!smtcState.hasSession || !smtcState.isPlaying) {
          clearInterval(smtcProgressTimer);
          smtcProgressTimer = null;
          return;
        }
        sceneLayerEl.querySelectorAll(".card--player").forEach((card) => updatePlayerProgressDOM(card));
      }, 250);
    } else if (!shouldTick && smtcProgressTimer) {
      clearInterval(smtcProgressTimer);
      smtcProgressTimer = null;
    }
  }

  function applySmtcState(next) {
    if (!next) return;
    smtcState = next;
    const now = Date.now();
    // Gunakan LastUpdatedTime dari SMTC jika valid & wajar, agar posisi realtime akurat seketika
    if (typeof next.lastUpdatedMs === "number" && next.lastUpdatedMs > 0 && Math.abs(now - next.lastUpdatedMs) < 30 * 60 * 1000) {
      smtcAnchorMs = next.lastUpdatedMs;
    } else {
      smtcAnchorMs = now;
    }
    updateAllPlayerCards();
    syncSmtcProgressTimer();
  }

  async function sendSmtcControl(action) {
    if (!hasTauri()) {
      showToast("Kontrol SMTC hanya tersedia di aplikasi desktop Windows");
      return;
    }
    try {
      await window.__TAURI__.core.invoke("smtc_control", { action });
    } catch (err) {
      showToast(`Kontrol media gagal: ${err}`);
    }
  }

  function addNewPlayerWidget() {
    if (board.items.some((it) => it.type === "player")) {
      showToast("Audio Player sudah ada di pegboard (maksimal 1)");
      return;
    }
    const w = Math.max(6, Math.min(10, Math.round(board.grid.cols * 0.21)));
    const h = Math.max(7, Math.min(12, Math.round(board.grid.rows * 0.44)));
    const free = findFirstFreeWhiteboardSlot(w, h);
    if (!free) {
      showToast(`Tidak ada slot kosong ${w}×${h} untuk Audio Player`);
      return;
    }
    board.items.push({
      id: generateId("ply"),
      type: "player",
      title: "Audio Player",
      slot: free,
      span: { w, h },
    });
    renderBoard(false);
    saveBoardData();
  }

  function updatePlayerCardDOM(card) {
    if (!card) return;
    card.classList.toggle("is-playing", Boolean(smtcState.hasSession && smtcState.isPlaying));

    const coverImg = card.querySelector(".player-cover-img");
    const placeholder = card.querySelector(".player-cover-placeholder");
    if (smtcState.hasSession && smtcState.thumbnail) {
      if (coverImg) {
        if (coverImg.src !== smtcState.thumbnail) coverImg.src = smtcState.thumbnail;
        coverImg.classList.remove("hidden");
      }
      if (placeholder) placeholder.classList.add("hidden");
    } else {
      if (coverImg) {
        coverImg.removeAttribute("src");
        coverImg.classList.add("hidden");
      }
      if (placeholder) placeholder.classList.remove("hidden");
    }

    const titleEl = card.querySelector(".player-title");
    if (titleEl) {
      const t = smtcState.hasSession && smtcState.title ? smtcState.title : "Tidak ada musik";
      titleEl.textContent = t;
      titleEl.title = t;
    }

    const artistEl = card.querySelector(".player-artist");
    if (artistEl) {
      const a = smtcState.hasSession
        ? smtcState.artist || smtcState.album || "Sedang diputar"
        : "Putar di YouTube Music / Spotify";
      artistEl.textContent = a;
      artistEl.title = a;
    }

    const sourceEl = card.querySelector(".player-source");
    if (sourceEl) {
      if (smtcState.hasSession && smtcState.sourceApp) {
        sourceEl.textContent = smtcState.sourceApp;
        sourceEl.classList.remove("hidden");
      } else {
        sourceEl.textContent = "";
        sourceEl.classList.add("hidden");
      }
    }

    updatePlayerProgressDOM(card);

    const playBtn = card.querySelector(".player-btn--play");
    if (playBtn) {
      playBtn.textContent = smtcState.hasSession && smtcState.isPlaying ? "❚❚" : "▶";
      playBtn.title = smtcState.hasSession && smtcState.isPlaying ? "Jeda" : "Putar";
    }
  }

  function updateAllPlayerCards() {
    if (IS_OVERLAY) return;
    sceneLayerEl.querySelectorAll(".card--player").forEach((card) => updatePlayerCardDOM(card));
  }

  function getPlayerMode(item) {
    const m = item && item.playerMode;
    return m === "mini" || m === "bar" ? m : "full";
  }

  function setPlayerMode(item, nextMode) {
    const normalized = nextMode === "mini" || nextMode === "bar" ? nextMode : "full";
    if (getPlayerMode(item) === normalized) return;

    const cols = Math.max(1, board.grid.cols || 48);
    const rows = Math.max(1, board.grid.rows || 27);
    let targetW;
    let targetH;
    if (normalized === "mini") {
      targetW = Math.max(7, Math.min(cols, Math.round(cols * 0.15)));
      targetH = Math.max(8, Math.min(rows, Math.round(rows * 0.3)));
    } else if (normalized === "bar") {
      targetW = Math.max(11, Math.min(cols, Math.round(cols * 0.26)));
      targetH = Math.max(3, Math.min(rows, Math.round(rows * 0.14)));
    } else {
      targetW = Math.max(10, Math.min(cols, Math.round(cols * 0.21)));
      targetH = Math.max(11, Math.min(rows, Math.round(rows * 0.42)));
    }

    const cur = getItemPxRect(item);
    const newW = Math.min(boardW, targetW * cellSize);
    const newH = Math.min(boardH, targetH * cellSize);
    const newLeft = Math.max(0, Math.min(boardW - newW, Math.round(cur.left / cellSize) * cellSize));
    const newTop = Math.max(0, Math.min(boardH - newH, Math.round(cur.top / cellSize) * cellSize));

    item.playerMode = normalized;
    item.span = { w: targetW, h: targetH };
    item.slot = {
      col: Math.max(0, Math.min(cols - targetW, Math.round(newLeft / cellSize))),
      row: Math.max(0, Math.min(rows - targetH, Math.round(newTop / cellSize))),
    };
    setItemBoxFromPx(item, newLeft, newTop, newW, newH);
    renderBoard(false);
    saveBoardData();
    syncInteractiveRects();
  }

  function createPlayerElement(item) {
    const mode = getPlayerMode(item);
    const pr = getItemPxRect(item);
    const card = document.createElement("article");
    card.className = `card card--player card--player--${mode}`;
    card.dataset.id = item.id;
    card.style.left = `${pr.left}px`;
    card.style.top = `${pr.top}px`;
    card.style.width = `${pr.width}px`;
    card.style.height = `${pr.height}px`;

    const inner = document.createElement("div");
    inner.className = "card-inner";

    // Kontrol mode (Full / Mini / Bar) & tombol hapus hover di pojok kanan atas
    const actions = document.createElement("div");
    actions.className = "player-actions";

    const modeSeg = document.createElement("div");
    modeSeg.className = "player-mode-seg";
    [
      { key: "full", label: "Full", title: "Mode Turntable Penuh" },
      { key: "mini", label: "Mini", title: "Mode Mini Turntable (Ringkas)" },
      { key: "bar", label: "Bar", title: "Mode Mini Horizontal Bar" },
    ].forEach((opt) => {
      const mBtn = document.createElement("button");
      mBtn.type = "button";
      mBtn.className = `player-mode-btn${mode === opt.key ? " active" : ""}`;
      mBtn.textContent = opt.label;
      mBtn.title = opt.title;
      mBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      mBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setPlayerMode(item, opt.key);
      });
      modeSeg.appendChild(mBtn);
    });
    actions.appendChild(modeSeg);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "card-action-btn card-action-btn--delete";
    delBtn.title = "Hapus Audio Player";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });
    actions.appendChild(delBtn);

    // Stage atas (Gaya A): Piringan Vinyl Besar dengan Sampul Album Bulat di Tengah + Tonearm
    const stage = document.createElement("div");
    stage.className = "player-stage";
    stage.title = "Drag untuk memindahkan Audio Player";

    const vinyl = document.createElement("div");
    vinyl.className = "player-vinyl";

    const coverImg = document.createElement("img");
    coverImg.className = "player-cover-img hidden";
    coverImg.alt = "Sampul album";

    const label = document.createElement("div");
    label.className = "player-vinyl-label";

    const placeholder = document.createElement("span");
    placeholder.className = "player-cover-placeholder hidden";
    placeholder.textContent = "♪";

    const spindle = document.createElement("span");
    spindle.className = "player-vinyl-spindle";
    spindle.setAttribute("aria-hidden", "true");

    vinyl.appendChild(coverImg);
    vinyl.appendChild(label);
    vinyl.appendChild(placeholder);
    vinyl.appendChild(spindle);

    const tonearm = document.createElement("div");
    tonearm.className = "player-tonearm";
    tonearm.setAttribute("aria-hidden", "true");
    tonearm.innerHTML =
      '<span class="player-tonearm-pivot"></span><span class="player-tonearm-rod"></span><span class="player-tonearm-head"></span>';

    const turntable = document.createElement("div");
    turntable.className = "player-turntable";
    turntable.appendChild(vinyl);
    turntable.appendChild(tonearm);

    // Fader Volume Vertikal Ramping di sebelah kanan pin / tonearm piringan hitam
    const volVert = document.createElement("div");
    volVert.className = "player-vol-vert";
    volVert.title = "Drag vertikal untuk mengatur volume Windows";

    const volTrack = document.createElement("div");
    volTrack.className = "player-vol-vtrack";
    const volFill = document.createElement("div");
    volFill.className = "player-vol-vfill";
    const volKnob = document.createElement("span");
    volKnob.className = "player-vol-vknob";
    volTrack.appendChild(volFill);
    volTrack.appendChild(volKnob);

    const volPct = document.createElement("span");
    volPct.className = "player-vol-vpct";
    const initPct = audioVolumeState.muted ? 0 : Math.round(Math.max(0, Math.min(1, audioVolumeState.level)) * 100);
    volFill.style.height = `${initPct}%`;
    volKnob.style.bottom = `${initPct}%`;
    volPct.textContent = `${initPct}%`;

    function applyVolFromClientY(clientY) {
      const r = volTrack.getBoundingClientRect();
      if (r.height <= 0) return;
      const ratio = Math.max(0, Math.min(1, (r.bottom - clientY) / r.height));
      audioVolumeState.level = ratio;
      audioVolumeState.muted = ratio <= 0.005;
      syncAudioVolumeDOM();
      scheduleSendAudioVolume(ratio);
    }

    volVert.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      audioVolDragging = true;
      applyVolFromClientY(e.clientY);
      volTrack.classList.add("is-dragging");
      try { volVert.setPointerCapture(e.pointerId); } catch (_) {}
      function onMove(ev) {
        applyVolFromClientY(ev.clientY);
      }
      function onUp() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        volTrack.classList.remove("is-dragging");
        audioVolDragging = false;
        try {
          if (volVert.hasPointerCapture(e.pointerId)) volVert.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });

    volVert.appendChild(volTrack);
    volVert.appendChild(volPct);

    stage.appendChild(turntable);
    stage.appendChild(volVert);

    // Info judul lagu, artis, sumber, dan progress bar
    const info = document.createElement("div");
    info.className = "player-info";

    const titleEl = document.createElement("div");
    titleEl.className = "player-title";

    const subrow = document.createElement("div");
    subrow.className = "player-subrow";

    const artistEl = document.createElement("span");
    artistEl.className = "player-artist";

    const sourceEl = document.createElement("span");
    sourceEl.className = "player-source hidden";

    subrow.appendChild(artistEl);
    subrow.appendChild(sourceEl);

    const progressWrap = document.createElement("div");
    progressWrap.className = "player-progress-wrap";
    progressWrap.innerHTML =
      '<span class="player-time player-time--cur">0:00</span><div class="player-progress-track"><div class="player-progress-fill"></div><div class="player-progress-knob"></div></div><span class="player-time player-time--dur">0:00</span>';

    info.appendChild(titleEl);
    info.appendChild(subrow);
    info.appendChild(progressWrap);

    // Kontrol Prev / Play-Pause / Next + Speaker Grille
    const bottom = document.createElement("div");
    bottom.className = "player-bottom";

    const controls = document.createElement("div");
    controls.className = "player-controls";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "player-btn";
    prevBtn.title = "Lagu sebelumnya";
    prevBtn.textContent = "⏮";
    prevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      sendSmtcControl("prev");
    });

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "player-btn player-btn--play";
    playBtn.title = "Putar / Jeda";
    playBtn.textContent = "▶";
    playBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      sendSmtcControl("toggle");
    });

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "player-btn";
    nextBtn.title = "Lagu berikutnya";
    nextBtn.textContent = "⏭";
    nextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      sendSmtcControl("next");
    });

    controls.appendChild(prevBtn);
    controls.appendChild(playBtn);
    controls.appendChild(nextBtn);

    const speaker = document.createElement("div");
    speaker.className = "player-speaker";
    speaker.setAttribute("aria-hidden", "true");

    bottom.appendChild(controls);
    bottom.appendChild(speaker);

    inner.appendChild(actions);
    inner.appendChild(stage);
    inner.appendChild(info);
    inner.appendChild(bottom);
    card.appendChild(inner);

    updatePlayerCardDOM(card);
    syncAudioVolumeDOM();
    attachWhiteboardDrag(stage, card, item);
    if (mode === "bar") {
      attachWhiteboardDrag(info, card, item);
    }
    return card;
  }

  let audioVolumeState = { level: 0.7, muted: false };
  let audioVolSendTimer = null;
  let audioVolPending = null;
  let audioVolDragging = false;

  function syncAudioVolumeDOM() {
    const pct = audioVolumeState.muted ? 0 : Math.round(Math.max(0, Math.min(1, audioVolumeState.level)) * 100);
    document.querySelectorAll(".card--player").forEach((card) => {
      const fill = card.querySelector(".player-vol-vfill");
      const knob = card.querySelector(".player-vol-vknob");
      const pctEl = card.querySelector(".player-vol-vpct");
      if (fill) fill.style.height = `${pct}%`;
      if (knob) knob.style.bottom = `${pct}%`;
      if (pctEl) pctEl.textContent = `${pct}%`;
    });
  }

  function fetchSystemAudioVolume() {
    if (!hasTauri() || IS_OVERLAY) return;
    window.__TAURI__.core
      .invoke("get_audio_volume")
      .then((st) => {
        if (st && typeof st.level === "number") {
          audioVolumeState = { level: st.level, muted: Boolean(st.muted) };
          syncAudioVolumeDOM();
        }
      })
      .catch(() => {});
  }

  function scheduleSendAudioVolume(level) {
    audioVolPending = level;
    if (audioVolSendTimer) return;
    audioVolSendTimer = setTimeout(() => {
      audioVolSendTimer = null;
      const lv = audioVolPending;
      audioVolPending = null;
      if (lv === null || !hasTauri()) return;
      window.__TAURI__.core
        .invoke("set_audio_volume", { level: lv })
        .then((st) => {
          if (st && typeof st.level === "number") {
            audioVolumeState = { level: st.level, muted: Boolean(st.muted) };
            syncAudioVolumeDOM();
          }
        })
        .catch(() => {});
    }, 45);
  }

  function toggleSystemAudioMute() {
    if (!hasTauri()) {
      audioVolumeState.muted = !audioVolumeState.muted;
      syncAudioVolumeDOM();
      return;
    }
    window.__TAURI__.core
      .invoke("toggle_audio_mute")
      .then((st) => {
        if (st && typeof st.level === "number") {
          audioVolumeState = { level: st.level, muted: Boolean(st.muted) };
          syncAudioVolumeDOM();
        }
      })
      .catch(() => {});
  }

  /* =========================================================
     1. APP DOCK — RESIZABLE COMPACT KEYCAP GRID (16 Vector Icons)
     ========================================================= */
  const DOCK_ICON_LIB = [
    { key: "vscode", label: "VS Code", svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 2L8.4 10.6 4.2 7.4 2 8.7v6.6l2.2 1.3 4.2-3.2 9.1 8.6 4.5-2.1V4.1L17.5 2zm0 4.9v10.2l-5.8-5.1 5.8-5.1z"/></svg>' },
    { key: "chrome", label: "Browser / Chrome", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/><path d="M12 8.5h8.2M8.8 13.8L4.7 6.8M15 14l-4.1 6.8"/></svg>' },
    { key: "figma", label: "Figma / Desain", svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 2A3.5 3.5 0 0 0 8.5 9H12V2H8.5zm0 7a3.5 3.5 0 0 0 0 7H12V9H8.5zm0 7a3.5 3.5 0 1 0 3.5 3.5V16H8.5zm3.5-14v7h3.5a3.5 3.5 0 1 0 0-7H12zm3.5 7a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg>' },
    { key: "slack", label: "Chat / Slack", svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5zM9 6a2 2 0 1 1 2-2v2H9zm0 1a2 2 0 1 1 0 4H4a2 2 0 1 1 0-4h5zm9 2a2 2 0 1 1 2 2h-2V9zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5zm-2 9a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5z"/></svg>' },
    { key: "notion", label: "Notion / Docs", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8.5 16.5v-9l7 9v-9"/></svg>' },
    { key: "spotify", label: "Spotify / Musik", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 9.8c2.8-.8 6.2-.5 8.5.8M8.7 13c2.2-.6 4.8-.4 6.8.7M9.5 16c1.6-.4 3.5-.3 5 .5"/></svg>' },
    { key: "ytmusic", label: "YouTube Music", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polygon points="10,8.5 16,12 10,15.5" fill="currentColor" stroke="none"/></svg>' },
    { key: "terminal", label: "Terminal", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7.5 9.5L10.5 12l-3 2.5M12.5 14.5h4"/></svg>' },
    { key: "git", label: "Git / Repo", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M6 8.5v7M18 8.5c0 4-12 2.5-12 7"/></svg>' },
    { key: "folder", label: "Folder", svg: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 6a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z"/></svg>' },
    { key: "mail", label: "Email", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5L12 13l8.5-6.5"/></svg>' },
    { key: "calc", label: "Kalkulator", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="6" width="8" height="3.5" fill="currentColor" stroke="none"/><circle cx="8.5" cy="13" r="1" fill="currentColor"/><circle cx="12" cy="13" r="1" fill="currentColor"/><circle cx="15.5" cy="13" r="1" fill="currentColor"/><circle cx="8.5" cy="17" r="1" fill="currentColor"/><circle cx="12" cy="17" r="1" fill="currentColor"/><circle cx="15.5" cy="17" r="1" fill="currentColor"/></svg>' },
    { key: "globe", label: "Website", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9h17M3.5 15h17"/></svg>' },
    { key: "code", label: "Code", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/></svg>' },
    { key: "notes", label: "Dokumen", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h8l4 4v14H6V3z"/><path d="M9 12h6M9 16h4"/></svg>' },
    { key: "settings", label: "Utilitas", svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v2.3M12 19.2v2.3M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.3M19.2 12h2.3M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>' },
  ];

  const LEGACY_EMOJI_TO_ICON = {
    "🌐": "chrome",
    "💻": "vscode",
    "🎵": "ytmusic",
    "📁": "folder",
    "🎨": "figma",
    "⚡": "terminal",
    "📝": "notes",
    "📧": "mail",
    "⚙": "settings",
  };

  function renderDockIconHtml(iconKey) {
    if (typeof iconKey === "string" && iconKey.startsWith("data:image/")) {
      return `<img class="dock-keycap-img" src="${escapeHtml(iconKey)}" alt="" draggable="false" />`;
    }
    const mapped = LEGACY_EMOJI_TO_ICON[iconKey] || iconKey;
    const found = DOCK_ICON_LIB.find((it) => it.key === mapped);
    if (found) {
      return found.svg.replace("<svg ", '<svg class="dock-keycap-svg" aria-hidden="true" ');
    }
    const safe = document.createElement("span");
    safe.textContent = iconKey || "+";
    return safe.outerHTML;
  }

  let dockScModalState = null;

  const DOCK_KEYCAP_PX = 46;
  const DOCK_GAP_PX = 6;
  const DOCK_FRAME_PX = 28; // 6px border*2 + 8px padding*2

  function getDockPixelSize(kCols, kRows) {
    const c = Math.max(1, Math.min(12, Math.round(kCols || 1)));
    const r = Math.max(1, Math.min(10, Math.round(kRows || 1)));
    return {
      cols: c,
      rows: r,
      wPx: c * DOCK_KEYCAP_PX + (c - 1) * DOCK_GAP_PX + DOCK_FRAME_PX,
      hPx: r * DOCK_KEYCAP_PX + (r - 1) * DOCK_GAP_PX + DOCK_FRAME_PX,
    };
  }

  function addNewDockWidget() {
    const kCols = 4;
    const kRows = 2;
    const free = findFirstFreeWhiteboardSlot(kCols * 2, kRows * 2) || { col: 2, row: 2 };
    board.items.push({
      id: generateId("dock"),
      type: "dock",
      title: "App Dock",
      shortcuts: [
        { id: generateId("sc"), label: "VS Code", target: "code", icon: "vscode", color: "sage" },
        { id: generateId("sc"), label: "Browser", target: "https://google.com", icon: "chrome", color: "cream" },
        { id: generateId("sc"), label: "Figma", target: "https://figma.com", icon: "figma", color: "terracotta" },
        { id: generateId("sc"), label: "YouTube Music", target: "https://music.youtube.com", icon: "ytmusic", color: "mustard" },
        { id: generateId("sc"), label: "Terminal", target: "wt.exe", icon: "terminal", color: "charcoal" },
        { id: generateId("sc"), label: "Folder Proyek", target: "D:\\Project", icon: "folder", color: "tan" },
      ],
      slot: free,
      span: { w: kCols, h: kRows },
    });
    renderBoard(false);
    saveBoardData();
  }

  async function launchDockShortcut(sc) {
    if (!sc || !sc.target) return;
    if (hasTauri()) {
      try {
        await window.__TAURI__.core.invoke("launch_shortcut", { target: sc.target });
        showToast(`Membuka ${sc.label}...`);
      } catch (err) {
        showToast(`Gagal membuka: ${err}`);
      }
    } else if (/^https?:\/\//i.test(sc.target)) {
      window.open(sc.target, "_blank");
    } else {
      showToast(`Target: ${sc.target}`);
    }
  }

  function openDockShortcutModalFromUI(dockId, shortcutId = null) {
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "dock-shortcut", dockId, shortcutId } })
        .catch(() => {});
    } else {
      openDockShortcutModal(dockId, shortcutId);
    }
  }

  function selectDockKeycapColor(color) {
    if (dockScModalState) dockScModalState.color = color;
    dockScColorBtns.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.kcolor === color);
    });
  }

  let dockSearchTimer = null;
  let dockSearchReqSeq = 0;

  function syncDockAppIconPreview() {
    if (!dockScAppIconPreviewEl || !dockScAppIconImgEl) return;
    const dataUrl = dockScModalState && dockScModalState.appIconDataUrl;
    if (dataUrl) {
      dockScAppIconImgEl.src = dataUrl;
      dockScAppIconPreviewEl.classList.remove("hidden");
    } else {
      dockScAppIconImgEl.removeAttribute("src");
      dockScAppIconPreviewEl.classList.add("hidden");
    }
  }

  function hideDockAppResults() {
    if (dockScResultsEl) {
      dockScResultsEl.classList.add("hidden");
      dockScResultsEl.innerHTML = "";
    }
  }

  function guessFallbackDockIconKey(name) {
    const low = String(name || "").toLowerCase();
    if (low.includes("code") || low.includes("studio")) return "vscode";
    if (low.includes("chrome") || low.includes("edge") || low.includes("firefox") || low.includes("brave")) return "chrome";
    if (low.includes("figma") || low.includes("photoshop") || low.includes("canva")) return "figma";
    if (low.includes("whatsapp") || low.includes("slack") || low.includes("discord") || low.includes("telegram") || low.includes("teams")) return "slack";
    if (low.includes("notion") || low.includes("word") || low.includes("notepad") || low.includes("obsidian")) return "notion";
    if (low.includes("spotify")) return "spotify";
    if (low.includes("youtube") || low.includes("music")) return "ytmusic";
    if (low.includes("terminal") || low.includes("powershell") || low.includes("cmd")) return "terminal";
    if (low.includes("git")) return "git";
    if (low.includes("explorer") || low.includes("folder")) return "folder";
    if (low.includes("mail") || low.includes("outlook")) return "mail";
    if (low.includes("calc")) return "calc";
    return "vscode";
  }

  function runDockAppSearch(query) {
    if (!dockScResultsEl) return;
    if (!hasTauri()) {
      dockScResultsEl.innerHTML = '<div class="dock-app-res-empty">Pencarian aplikasi hanya aktif di aplikasi desktop</div>';
      dockScResultsEl.classList.remove("hidden");
      return;
    }
    const seq = ++dockSearchReqSeq;
    window.__TAURI__.core
      .invoke("search_installed_apps", { query: query || "" })
      .then((apps) => {
        if (seq !== dockSearchReqSeq || !dockScModalState) return;
        dockScResultsEl.innerHTML = "";
        if (!Array.isArray(apps) || !apps.length) {
          dockScResultsEl.innerHTML = '<div class="dock-app-res-empty">Aplikasi tidak ditemukan — kamu tetap bisa isi path / URL manual di bawah</div>';
          dockScResultsEl.classList.remove("hidden");
          return;
        }
        for (const app of apps) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "dock-app-res-item";
          btn.setAttribute("role", "option");
          const fallbackKey = guessFallbackDockIconKey(app.name);
          const fallbackSvg = (DOCK_ICON_LIB.find((it) => it.key === fallbackKey) || DOCK_ICON_LIB[0]).svg;
          btn.innerHTML = `
            ${
              app.iconDataUrl
                ? `<img class="dock-app-res-icon" src="${escapeHtml(app.iconDataUrl)}" alt="" />`
                : `<span class="dock-app-res-icon dock-app-res-icon--fallback">${fallbackSvg}</span>`
            }
            <span class="dock-app-res-meta">
              <span class="dock-app-res-name">${escapeHtml(app.name)}</span>
              <span class="dock-app-res-path">${escapeHtml(app.path)}</span>
            </span>
          `;
          btn.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            dockScLabelEl.value = app.name.slice(0, 40);
            dockScTargetEl.value = app.path;
            if (dockScSearchEl) dockScSearchEl.value = app.name;
            if (app.iconDataUrl && dockScModalState) {
              dockScModalState.appIconDataUrl = app.iconDataUrl;
              dockScIconEl.value = "";
              renderDockIconPicker("");
              syncDockAppIconPreview();
            } else if (dockScModalState) {
              dockScModalState.appIconDataUrl = null;
              dockScIconEl.value = fallbackKey;
              renderDockIconPicker(fallbackKey);
              syncDockAppIconPreview();
            }
            hideDockAppResults();
          });
          dockScResultsEl.appendChild(btn);
        }
        dockScResultsEl.classList.remove("hidden");
      })
      .catch((err) => {
        if (seq !== dockSearchReqSeq) return;
        dockScResultsEl.innerHTML = `<div class="dock-app-res-empty">Gagal mencari aplikasi: ${escapeHtml(String(err || ""))}</div>`;
        dockScResultsEl.classList.remove("hidden");
      });
  }

  function openDockShortcutModal(dockId, shortcutId = null) {
    const dock = board.items.find((it) => it.id === dockId && it.type === "dock");
    if (!dock) {
      maybeAutoReturnToWallpaper();
      return;
    }
    const sc = shortcutId && Array.isArray(dock.shortcuts)
      ? dock.shortcuts.find((s) => s.id === shortcutId)
      : null;
    const isDataImg = Boolean(sc && typeof sc.icon === "string" && sc.icon.startsWith("data:image/"));

    dockScModalState = {
      dockId,
      shortcutId: sc ? sc.id : null,
      color: (sc && sc.color) || "cream",
      appIconDataUrl: isDataImg ? sc.icon : null,
    };
    dockScTitleEl.textContent = sc ? "Edit Shortcut App Dock" : "Tambah Shortcut App Dock";
    if (dockScSearchEl) dockScSearchEl.value = "";
    hideDockAppResults();
    dockScLabelEl.value = sc ? sc.label : "";
    dockScTargetEl.value = sc ? sc.target : "";
    dockScIconEl.value = isDataImg ? "" : (sc && sc.icon) || "vscode";
    dockScDeleteBtn.classList.toggle("hidden", !sc);
    selectDockKeycapColor(dockScModalState.color);
    syncDockAppIconPreview();
    renderDockIconPicker(dockScIconEl.value);

    dockScBackdropEl.classList.remove("hidden");
    if (!sc && dockScSearchEl) {
      dockScSearchEl.focus();
      runDockAppSearch("");
    } else {
      dockScLabelEl.focus();
    }
  }

  function renderDockIconPicker(activeKey) {
    if (!dockIconGridEl) return;
    dockIconGridEl.innerHTML = "";
    for (const ic of DOCK_ICON_LIB) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `dock-icon-choice${ic.key === activeKey ? " selected" : ""}`;
      btn.title = ic.label;
      btn.innerHTML = ic.svg;
      btn.addEventListener("click", () => {
        if (dockScModalState) dockScModalState.appIconDataUrl = null;
        syncDockAppIconPreview();
        dockScIconEl.value = ic.key;
        renderDockIconPicker(ic.key);
      });
      dockIconGridEl.appendChild(btn);
    }
  }

  function closeDockShortcutModal() {
    hideDockAppResults();
    dockScBackdropEl.classList.add("hidden");
    dockScModalState = null;
    maybeAutoReturnToWallpaper();
  }

  function handleDockShortcutSubmit(e) {
    e.preventDefault();
    if (!dockScModalState) return;
    const dock = board.items.find((it) => it.id === dockScModalState.dockId && it.type === "dock");
    if (!dock) return;
    if (!Array.isArray(dock.shortcuts)) dock.shortcuts = [];

    const label = dockScLabelEl.value.trim();
    const target = dockScTargetEl.value.trim();
    const icon = (dockScModalState.appIconDataUrl) || dockScIconEl.value.trim() || "vscode";
    const color = dockScModalState.color || "cream";
    if (!label || !target) return;

    if (dockScModalState.shortcutId) {
      const sc = dock.shortcuts.find((s) => s.id === dockScModalState.shortcutId);
      if (sc) {
        sc.label = label;
        sc.target = target;
        sc.icon = icon;
        sc.color = color;
      }
    } else {
      dock.shortcuts.push({ id: generateId("sc"), label, target, icon, color });
    }

    closeDockShortcutModal();
    renderBoard(false);
    saveBoardData();
  }

  function deleteDockShortcutCurrent() {
    if (!dockScModalState || !dockScModalState.shortcutId) return;
    const dock = board.items.find((it) => it.id === dockScModalState.dockId && it.type === "dock");
    if (dock && Array.isArray(dock.shortcuts)) {
      dock.shortcuts = dock.shortcuts.filter((s) => s.id !== dockScModalState.shortcutId);
    }
    closeDockShortcutModal();
    renderBoard(false);
    saveBoardData();
  }

  function attachCardResize(handleEl, cardEl, item, minW = 3, minH = 2) {
    handleEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origRect = getItemPxRect(item);
      let targetW = origRect.width;
      let targetH = origRect.height;

      cardEl.classList.add("resizing");
      try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const minPxW = Math.max(150, Math.round(minW * 38 * boardScale));
        const minPxH = Math.max(140, Math.round(minH * 38 * boardScale));
        const maxPxW = Math.max(minPxW, boardW - origRect.left);
        const maxPxH = Math.max(minPxH, boardH - origRect.top);
        const candW = Math.max(minPxW, Math.min(maxPxW, Math.round((origRect.width + (ev.clientX - startX)) / cellSize) * cellSize));
        const candH = Math.max(minPxH, Math.min(maxPxH, Math.round((origRect.height + (ev.clientY - startY)) / cellSize) * cellSize));
        if (canPlaceBoxPx(item.id, origRect.left, origRect.top, candW, candH, 0)) {
          targetW = candW;
          targetH = candH;
          cardEl.style.width = `${targetW}px`;
          cardEl.style.height = `${targetH}px`;
        }
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (handleEl.hasPointerCapture(e.pointerId)) handleEl.releasePointerCapture(e.pointerId);
        } catch (_) {}
        cardEl.classList.remove("resizing");
        if (Math.abs(targetW - origRect.width) > 0.5 || Math.abs(targetH - origRect.height) > 0.5) {
          setItemBoxFromPx(item, origRect.left, origRect.top, targetW, targetH);
          item.span.w = Math.max(minW, Math.round(targetW / cellSize));
          item.span.h = Math.max(minH, Math.round(targetH / cellSize));
          const wbList = cardEl.querySelector(".wb-list");
          if (wbList) wbList.dispatchEvent(new Event("scroll"));
          saveBoardData();
          syncInteractiveRects();
        }
      }

      function onCancel() {
        cleanup();
        cardEl.classList.remove("resizing");
        cardEl.style.width = `${origRect.width}px`;
        cardEl.style.height = `${origRect.height}px`;
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function attachDockKeycapResize(handleEl, cardEl, gridEl, item) {
    handleEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origRect = getItemPxRect(item);
      const origCols = Math.max(1, Math.min(12, Math.round(item.span.w || 4)));
      const origRows = Math.max(1, Math.min(10, Math.round(item.span.h || 2)));
      const unitW = origRect.width / origCols;
      const unitH = origRect.height / origRows;
      let targetCols = origCols;
      let targetRows = origRows;

      cardEl.classList.add("resizing");
      try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}

      function applySize(c, r) {
        cardEl.style.width = `${c * unitW}px`;
        cardEl.style.height = `${r * unitH}px`;
        gridEl.style.gridTemplateColumns = `repeat(${c}, minmax(0, 1fr))`;
        gridEl.style.gridTemplateRows = `repeat(${r}, minmax(0, 1fr))`;
      }

      function onMove(ev) {
        const dCols = Math.round((ev.clientX - startX) / Math.max(24, unitW));
        const dRows = Math.round((ev.clientY - startY) / Math.max(24, unitH));
        const maxCols = Math.min(12, Math.max(1, Math.floor((boardW - origRect.left) / Math.max(24, unitW))));
        const maxRows = Math.min(10, Math.max(1, Math.floor((boardH - origRect.top) / Math.max(24, unitH))));
        const candCols = Math.max(1, Math.min(maxCols, origCols + dCols));
        const candRows = Math.max(1, Math.min(maxRows, origRows + dRows));
        if (candCols !== targetCols || candRows !== targetRows) {
          if (canPlaceBoxPx(item.id, origRect.left, origRect.top, candCols * unitW, candRows * unitH, 0)) {
            targetCols = candCols;
            targetRows = candRows;
            applySize(targetCols, targetRows);
          }
        }
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (handleEl.hasPointerCapture(e.pointerId)) handleEl.releasePointerCapture(e.pointerId);
        } catch (_) {}
        cardEl.classList.remove("resizing");
        if (targetCols !== origCols || targetRows !== origRows) {
          item.span.w = targetCols;
          item.span.h = targetRows;
          setItemBoxFromPx(item, origRect.left, origRect.top, targetCols * unitW, targetRows * unitH);
          saveBoardData();
          syncInteractiveRects();
        }
      }

      function onCancel() {
        cleanup();
        cardEl.classList.remove("resizing");
        applySize(origCols, origRows);
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function attachDockKeycapReorder(wrapEl, btnEl, gridEl, item, sc) {
    btnEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      let isDragging = false;
      let hoveredTargetId = null;

      function clearDropHighlight() {
        gridEl.querySelectorAll(".dock-keycap-wrap.is-keycap-drop-target").forEach((el) => {
          el.classList.remove("is-keycap-drop-target");
        });
      }

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          wrapEl.classList.add("is-keycap-dragging");
        }
        if (!isDragging) return;

        let foundId = null;
        const wraps = gridEl.querySelectorAll(".dock-keycap-wrap[data-shortcut-id]");
        for (const w of wraps) {
          const r = w.getBoundingClientRect();
          if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
            if (w.dataset.shortcutId !== sc.id) {
              foundId = w.dataset.shortcutId;
            }
            break;
          }
        }
        if (foundId !== hoveredTargetId) {
          clearDropHighlight();
          hoveredTargetId = foundId;
          if (foundId) {
            const targetWrap = gridEl.querySelector(`.dock-keycap-wrap[data-shortcut-id="${foundId}"]`);
            if (targetWrap) targetWrap.classList.add("is-keycap-drop-target");
          }
        }
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        wrapEl.classList.remove("is-keycap-dragging");
        clearDropHighlight();
        if (!isDragging) return;

        wrapEl.dataset.suppressClick = "1";
        setTimeout(() => { delete wrapEl.dataset.suppressClick; }, 60);

        if (hoveredTargetId && Array.isArray(item.shortcuts)) {
          const fromIdx = item.shortcuts.findIndex((s) => s.id === sc.id);
          const toIdx = item.shortcuts.findIndex((s) => s.id === hoveredTargetId);
          if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
            const [moved] = item.shortcuts.splice(fromIdx, 1);
            item.shortcuts.splice(toIdx, 0, moved);
            renderBoard(false);
            saveBoardData();
          }
        }
      }

      function onCancel() {
        cleanup();
        wrapEl.classList.remove("is-keycap-dragging");
        clearDropHighlight();
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function createDockElement(item) {
    const shortcuts = Array.isArray(item.shortcuts) ? item.shortcuts : (item.shortcuts = []);
    const kCols = Math.max(1, Math.min(12, Math.round(item.span.w || 4)));
    const kRows = Math.max(1, Math.min(10, Math.round(item.span.h || 2)));
    const dr = getItemPxRect(item);
    const card = document.createElement("article");
    card.className = "card card--dock";
    card.dataset.id = item.id;
    card.style.left = `${dr.left}px`;
    card.style.top = `${dr.top}px`;
    card.style.width = `${dr.width}px`;
    card.style.height = `${dr.height}px`;

    const inner = document.createElement("div");
    inner.className = "card-inner";
    inner.title = "Drag bingkai untuk memindahkan App Dock, drag keycap untuk mengatur urutan, drag sudut kanan bawah untuk resize";

    const actions = document.createElement("div");
    actions.className = "dock-header-actions";
    const addHdrBtn = document.createElement("button");
    addHdrBtn.type = "button";
    addHdrBtn.className = "card-action-btn";
    addHdrBtn.title = "Tambah shortcut baru";
    addHdrBtn.textContent = "+";
    addHdrBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openDockShortcutModalFromUI(item.id, null);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "card-action-btn card-action-btn--delete";
    delBtn.title = "Hapus App Dock";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });
    actions.appendChild(addHdrBtn);
    actions.appendChild(delBtn);

    const grid = document.createElement("div");
    grid.className = "dock-grid";
    grid.style.gridTemplateColumns = `repeat(${kCols}, minmax(0, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${kRows}, minmax(0, 1fr))`;

    for (const sc of shortcuts) {
      const wrap = document.createElement("div");
      wrap.className = "dock-keycap-wrap";
      wrap.dataset.shortcutId = sc.id;

      const tip = document.createElement("span");
      tip.className = "dock-keycap-tooltip";
      tip.textContent = sc.label;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dock-keycap";
      btn.dataset.color = sc.color || "cream";
      btn.title = `${sc.label} (${sc.target}) — Drag untuk ubah urutan, klik ✎ / kanan untuk edit`;
      btn.innerHTML = renderDockIconHtml(sc.icon || "vscode");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (wrap.dataset.suppressClick) return;
        launchDockShortcut(sc);
      });
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openDockShortcutModalFromUI(item.id, sc.id);
      });
      attachDockKeycapReorder(wrap, btn, grid, item, sc);

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "dock-keycap-edit";
      editBtn.dataset.dockId = item.id;
      editBtn.dataset.shortcutId = sc.id;
      editBtn.title = "Edit shortcut";
      editBtn.textContent = "✎";
      editBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openDockShortcutModalFromUI(item.id, sc.id);
      });

      wrap.appendChild(tip);
      wrap.appendChild(btn);
      wrap.appendChild(editBtn);
      grid.appendChild(wrap);
    }

    // Tombol '+' di slot terakhir untuk menambah shortcut baru
    const addWrap = document.createElement("div");
    addWrap.className = "dock-keycap-wrap";
    const addTip = document.createElement("span");
    addTip.className = "dock-keycap-tooltip";
    addTip.textContent = "Tambah Shortcut";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "dock-keycap dock-keycap--add";
    addBtn.title = "Tambah shortcut baru";
    addBtn.textContent = "+";
    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openDockShortcutModalFromUI(item.id, null);
    });
    addWrap.appendChild(addTip);
    addWrap.appendChild(addBtn);
    grid.appendChild(addWrap);

    const resizeHandle = document.createElement("div");
    resizeHandle.className = "dock-resize-handle";
    resizeHandle.title = "Drag untuk mengatur jumlah kolom & baris keycap";
    resizeHandle.textContent = "⤡";
    attachDockKeycapResize(resizeHandle, card, grid, item);

    inner.appendChild(actions);
    inner.appendChild(grid);
    inner.appendChild(resizeHandle);
    card.appendChild(inner);

    attachWhiteboardDrag(inner, card, item);
    return card;
  }

  /* =========================================================
     2. MINI PASSWORD VAULT (AES-256-GCM Encrypted Safe)
     ========================================================= */
  let vaultEntries = [];
  let vaultInitialized = false;
  let vaultEditingEntryId = null;

  function addNewVaultWidget() {
    const firstShelf = board.items.find((it) => it.type === "shelf");
    if (!firstShelf) {
      showToast("Tambahkan Papan Rak Kayu terlebih dahulu untuk menaruh Brankas");
      return;
    }
    const existing = board.items.find((it) => it.type === "vault");
    if (existing) {
      showToast("Mini Password Vault sudah ada di rak kayu Anda");
      return;
    }
    board.items.push({
      id: generateId("vault"),
      type: "vault",
      shelfId: firstShelf.id,
      shelfOffset: 0.5,
      slot: { col: 0, row: 0 },
      span: { w: 2, h: 2 },
    });
    renderBoard(false);
    saveBoardData();
  }

  function openVaultModalFromUI() {
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "vault" } })
        .catch(() => {});
    } else {
      openVaultModal();
    }
  }

  async function openVaultModal() {
    vaultAuthErrorEl.classList.add("hidden");
    vaultMasterInputEl.value = "";
    vaultEntryFormEl.classList.add("hidden");
    vaultEditingEntryId = null;

    if (!hasTauri()) {
      vaultAuthDescEl.textContent = "Mini Password Vault (AES-256) hanya tersedia di aplikasi desktop.";
      vaultAuthFormEl.classList.remove("hidden");
      vaultMainViewEl.classList.add("hidden");
      vaultBtnAddEl.classList.add("hidden");
      vaultBtnLockEl.classList.add("hidden");
      vaultBackdropEl.classList.remove("hidden");
      return;
    }

    try {
      const st = await window.__TAURI__.core.invoke("vault_status");
      vaultInitialized = Boolean(st && st.initialized);
      if (st && st.unlocked) {
        vaultEntries = await window.__TAURI__.core.invoke("vault_list");
        showVaultUnlockedUI();
      } else {
        showVaultAuthUI();
      }
    } catch (err) {
      showVaultAuthUI();
      vaultAuthErrorEl.textContent = String(err);
      vaultAuthErrorEl.classList.remove("hidden");
    }
    vaultBackdropEl.classList.remove("hidden");
  }

  function showVaultAuthUI() {
    vaultAuthFormEl.classList.remove("hidden");
    vaultMainViewEl.classList.add("hidden");
    vaultBtnAddEl.classList.add("hidden");
    vaultBtnLockEl.classList.add("hidden");
    if (vaultInitialized) {
      vaultAuthDescEl.textContent = "Masukkan Master Password untuk membuka brankas terenkripsi (AES-256-GCM).";
      vaultAuthSubmitBtn.textContent = "Buka Brankas";
    } else {
      vaultAuthDescEl.textContent = "Buat Master Password pertama kali untuk mengenkripsi brankas akun Anda.";
      vaultAuthSubmitBtn.textContent = "Buat Brankas";
    }
    setTimeout(() => vaultMasterInputEl.focus(), 20);
  }

  function showVaultUnlockedUI() {
    vaultAuthFormEl.classList.add("hidden");
    vaultMainViewEl.classList.remove("hidden");
    vaultBtnAddEl.classList.remove("hidden");
    vaultBtnLockEl.classList.remove("hidden");
    vaultSearchInputEl.value = "";
    renderVaultList();
  }

  function closeVaultModal() {
    vaultBackdropEl.classList.add("hidden");
    vaultEntryFormEl.classList.add("hidden");
    vaultMasterInputEl.value = "";
    maybeAutoReturnToWallpaper();
  }

  async function handleVaultAuthSubmit(e) {
    e.preventDefault();
    if (!hasTauri()) return;
    const pw = vaultMasterInputEl.value;
    if (!pw) return;
    vaultAuthErrorEl.classList.add("hidden");
    try {
      const cmd = vaultInitialized ? "vault_unlock" : "vault_setup";
      vaultEntries = await window.__TAURI__.core.invoke(cmd, { masterPassword: pw });
      vaultInitialized = true;
      vaultMasterInputEl.value = "";
      showVaultUnlockedUI();
      showToast("Brankas terbuka");
    } catch (err) {
      vaultAuthErrorEl.textContent = String(err);
      vaultAuthErrorEl.classList.remove("hidden");
      vaultMasterInputEl.select();
    }
  }

  async function lockVaultFromUI() {
    if (hasTauri()) {
      await window.__TAURI__.core.invoke("vault_lock").catch(() => {});
    }
    vaultEntries = [];
    showVaultAuthUI();
    showToast("Brankas dikunci 🔒");
  }

  function renderVaultList() {
    const q = (vaultSearchInputEl.value || "").trim().toLowerCase();
    const list = q
      ? vaultEntries.filter(
          (e) =>
            (e.service || "").toLowerCase().includes(q) ||
            (e.username || "").toLowerCase().includes(q)
        )
      : vaultEntries;

    vaultListEl.innerHTML = "";
    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "trash-empty";
      empty.textContent = q
        ? "Tidak ada akun yang cocok."
        : "Brankas masih kosong. Klik '+ Akun' untuk menyimpan kredensial terenkripsi.";
      vaultListEl.appendChild(empty);
      return;
    }

    for (const entry of list) {
      const row = document.createElement("div");
      row.className = "vault-item";

      const info = document.createElement("div");
      info.className = "vault-item-info";
      const svc = document.createElement("div");
      svc.className = "vault-item-service";
      svc.textContent = entry.service;
      const usr = document.createElement("div");
      usr.className = "vault-item-user";
      usr.textContent = entry.username;
      const dots = document.createElement("div");
      dots.className = "vault-item-dots";
      dots.textContent = "••••••••";
      info.appendChild(svc);
      info.appendChild(usr);
      info.appendChild(dots);

      const acts = document.createElement("div");
      acts.className = "vault-item-actions";

      const seqBtn = document.createElement("button");
      seqBtn.type = "button";
      seqBtn.className = "vault-copy-btn vault-copy-btn--seq";
      seqBtn.textContent = "User→Pass";
      seqBtn.title = "Salin Username lalu otomatis ganti ke Password dalam 4 detik & tutup brankas";
      seqBtn.addEventListener("click", async () => {
        try {
          await window.__TAURI__.core.invoke("vault_copy_sequence", {
            username: entry.username,
            password: entry.password,
          });
          closeVaultModal();
          showToast("Username tersalin! Password otomatis masuk 4 detik lagi...");
        } catch (err) {
          showToast(`Gagal salin: ${err}`);
        }
      });

      const copyUserBtn = document.createElement("button");
      copyUserBtn.type = "button";
      copyUserBtn.className = "vault-copy-btn";
      copyUserBtn.textContent = "User";
      copyUserBtn.title = "Salin username";
      copyUserBtn.addEventListener("click", async () => {
        try {
          await window.__TAURI__.core.invoke("vault_copy_secret", { text: entry.username, isPassword: false });
          showToast("Username tersalin ✓");
        } catch (err) {
          showToast(`Gagal salin: ${err}`);
        }
      });

      const copyPassBtn = document.createElement("button");
      copyPassBtn.type = "button";
      copyPassBtn.className = "vault-copy-btn vault-copy-btn--pass";
      copyPassBtn.textContent = "Pass 🔑";
      copyPassBtn.title = "Salin password (auto-clear 30 detik)";
      copyPassBtn.addEventListener("click", async () => {
        try {
          await window.__TAURI__.core.invoke("vault_copy_secret", { text: entry.password, isPassword: true });
          showToast("Password tersalin ✓ (auto-hapus 30d)");
        } catch (err) {
          showToast(`Gagal salin: ${err}`);
        }
      });

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "vault-copy-btn";
      editBtn.textContent = "✎";
      editBtn.title = "Edit akun";
      editBtn.addEventListener("click", () => {
        vaultEditingEntryId = entry.id;
        vaultEntryServiceEl.value = entry.service;
        vaultEntryUserEl.value = entry.username;
        vaultEntryPassEl.value = entry.password;
        vaultEntryFormEl.classList.remove("hidden");
        vaultEntryServiceEl.focus();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-danger-sm";
      delBtn.textContent = "×";
      delBtn.title = "Hapus akun";
      delBtn.addEventListener("click", async () => {
        try {
          vaultEntries = await window.__TAURI__.core.invoke("vault_delete_entry", { id: entry.id });
          renderVaultList();
          showToast("Akun dihapus dari brankas");
        } catch (err) {
          showToast(`Gagal hapus: ${err}`);
        }
      });

      acts.appendChild(seqBtn);
      acts.appendChild(copyUserBtn);
      acts.appendChild(copyPassBtn);
      acts.appendChild(editBtn);
      acts.appendChild(delBtn);

      row.appendChild(info);
      row.appendChild(acts);
      vaultListEl.appendChild(row);
    }
  }

  async function handleVaultEntrySubmit(e) {
    e.preventDefault();
    if (!hasTauri()) return;
    const entry = {
      id: vaultEditingEntryId || generateId("acc"),
      service: vaultEntryServiceEl.value.trim(),
      username: vaultEntryUserEl.value.trim(),
      password: vaultEntryPassEl.value,
      notes: "",
    };
    if (!entry.service || !entry.username || !entry.password) return;
    try {
      vaultEntries = await window.__TAURI__.core.invoke("vault_save_entry", { entry });
      vaultEditingEntryId = null;
      vaultEntryFormEl.classList.add("hidden");
      renderVaultList();
      showToast("Akun tersimpan & terenkripsi 🔒");
    } catch (err) {
      showToast(`Gagal simpan: ${err}`);
    }
  }

  function createVaultElement(item) {
    const card = document.createElement("div");
    card.className = "card card--vault";
    card.dataset.id = item.id;
    card.title = "Mini Password Vault (AES-256) — Klik untuk membuka brankas, drag untuk geser di rak";

    card.innerHTML = `
      <div class="vault-safe">
        <span class="vault-plate">VAULT</span>
        <div class="vault-hardware">
          <span class="vault-keyhole"></span>
          <span class="vault-dial"></span>
        </div>
      </div>
    `;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "vault-del-btn";
    delBtn.title = "Hapus ikon brankas dari rak (data vault.enc tetap aman)";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });
    card.appendChild(delBtn);

    positionShelfMountedItem(card, item);
    attachShelfGadgetDrag(card, item, () => openVaultModalFromUI());
    return card;
  }

  /* =========================================================
     3. GALLERY TANAMAN HIAS & PEMANIS DEKORATIF (11 VARIASI)
     ========================================================= */
  const DECOR_CATALOG = [
    { kind: "cactus", group: "plant", name: "Kaktus Pot Terracotta" },
    { kind: "monstera", group: "plant", name: "Monstera Mini" },
    { kind: "pothos", group: "plant", name: "Sirih Gading Menjuntai" },
    { kind: "succulent", group: "plant", name: "Sukulen Mangkuk" },
    { kind: "snake_plant", group: "plant", name: "Lidah Mertua Mini" },
    { kind: "bonsai", group: "plant", name: "Bonsai Mini" },
    { kind: "coffee_mug", group: "ornament", name: "Mug Kopi Hangat" },
    { kind: "hourglass", group: "ornament", name: "Jam Pasir Kuningan" },
    { kind: "desk_lamp", group: "ornament", name: "Lampu Meja Mini" },
    { kind: "retro_camera", group: "ornament", name: "Kamera Analog Mini" },
    { kind: "cat_globe", group: "ornament", name: "Kucing & Globe Mini" },
    { kind: "terrarium", group: "ornament", name: "Terrarium Kaca Mini" },
    { kind: "maneki_neko", group: "ornament", name: "Kucing Maneki-Neko" },
  ];

  function getDecorVisualHtml(kind, includeEffects = true) {
    const valid = DECOR_CATALOG.some((d) => d.kind === kind) ? kind : "cactus";
    let html = `<img class="decor-img" src="assets/decor/${valid}.png" alt="${valid}" draggable="false" />`;
    if (includeEffects && valid === "coffee_mug") {
      html += `<svg class="decor-steam-overlay" viewBox="0 0 36 28" aria-hidden="true">
        <path class="decor-steam" d="M12 24 Q9 17 14 11 Q17 6 13 2" fill="none" stroke="rgba(250,244,230,0.85)" stroke-width="2.2" stroke-linecap="round"/>
        <path class="decor-steam decor-steam--2" d="M23 24 Q26 17 21 11 Q18 6 22 2" fill="none" stroke="rgba(250,244,230,0.78)" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    }
    if (includeEffects && valid === "desk_lamp") {
      html += `<span class="decor-lamp-glow-overlay" aria-hidden="true"></span>`;
    }
    return html;
  }

  function openDecorGalleryFromUI() {
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "decor-gallery" } })
        .catch(() => {});
    } else {
      openDecorGallery();
    }
  }

  function openDecorGallery() {
    decorGridPlantsEl.innerHTML = "";
    decorGridOrnamentsEl.innerHTML = "";

    for (const entry of DECOR_CATALOG) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "decor-gallery-card";
      btn.innerHTML = `
        <div class="decor-gallery-preview">${getDecorVisualHtml(entry.kind, false)}</div>
        <span class="decor-gallery-name">${entry.name}</span>
      `;
      btn.addEventListener("click", () => {
        addNewDecorItem(entry.kind, entry.name);
        closeDecorGallery();
      });
      if (entry.group === "plant") decorGridPlantsEl.appendChild(btn);
      else decorGridOrnamentsEl.appendChild(btn);
    }

    decorGalleryBackdropEl.classList.remove("hidden");
  }

  function closeDecorGallery() {
    decorGalleryBackdropEl.classList.add("hidden");
    maybeAutoReturnToWallpaper();
  }

  function addNewDecorItem(kind, label) {
    const firstShelf = board.items.find((it) => it.type === "shelf");
    if (!firstShelf) {
      showToast("Tambahkan Papan Rak Kayu terlebih dahulu untuk menaruh dekorasi");
      return;
    }
    const existingOnShelf = board.items.filter((it) => it.shelfId === firstShelf.id).length;
    const offset = Math.max(0.12, Math.min(0.88, 0.18 + ((existingOnShelf * 0.17) % 0.7)));
    board.items.push({
      id: generateId("dec"),
      type: "decor",
      decorKind: kind,
      decorState: kind === "desk_lamp",
      shelfId: firstShelf.id,
      shelfOffset: Number(offset.toFixed(3)),
      slot: { col: 0, row: 0 },
      span: { w: 2, h: 2 },
    });
    renderBoard(false);
    saveBoardData();
    showToast(`${label || "Dekorasi"} diletakkan di atas rak`);
  }

  function attachShelfGadgetDrag(cardEl, item, onClickAction) {
    cardEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(cardEl.style.left) || 0;
      const origTop = parseFloat(cardEl.style.top) || 0;
      const itemWidth = cardEl.offsetWidth || 64;
      const itemHeight = cardEl.offsetHeight || 68;

      let isDragging = false;
      let candidateShelf = null;
      try { cardEl.setPointerCapture(e.pointerId); } catch (_) {}

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          cardEl.classList.add("dragging");
        }
        if (!isDragging) return;

        const newLeft = origLeft + dx;
        const newTop = origTop + dy;
        cardEl.style.left = `${newLeft}px`;
        cardEl.style.top = `${newTop}px`;

        candidateShelf = findClosestShelfForItem(newLeft + itemWidth * 0.5, newTop + itemHeight);
        highlightShelfTarget(candidateShelf ? candidateShelf.shelfId : null);
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        try {
          if (cardEl.hasPointerCapture(e.pointerId)) cardEl.releasePointerCapture(e.pointerId);
        } catch (_) {}

        if (!isDragging) {
          if (onClickAction) onClickAction();
          return;
        }

        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);

        if (candidateShelf) {
          item.shelfId = candidateShelf.shelfId;
          item.shelfOffset = Number(candidateShelf.offset.toFixed(4));
          positionShelfMountedItem(cardEl, item);
          saveBoardData();
          syncInteractiveRects();
        } else {
          cardEl.classList.add("snap-back");
          positionShelfMountedItem(cardEl, item);
          setTimeout(() => cardEl.classList.remove("snap-back"), 200);
          showToast("Objek ini wajib diletakkan di atas papan rak");
        }
      }

      function onCancel() {
        cleanup();
        cardEl.classList.remove("dragging");
        highlightShelfTarget(null);
        positionShelfMountedItem(cardEl, item);
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  function createDecorElement(item) {
    const kind = item.decorKind || "cactus";
    const meta = DECOR_CATALOG.find((d) => d.kind === kind);
    const card = document.createElement("div");
    card.className = "card card--decor";
    if (kind === "desk_lamp" && item.decorState) card.classList.add("is-lit");
    if (kind === "hourglass" && item.decorState) card.classList.add("is-flipped");
    card.dataset.id = item.id;
    card.dataset.decor = kind;
    card.title = meta
      ? `${meta.name}${
          kind === "desk_lamp"
            ? " — Klik untuk nyala/mati"
            : kind === "hourglass"
            ? " — Klik untuk balik"
            : kind === "maneki_neko"
            ? " — Klik untuk melambai"
            : ""
        }`
      : "Dekorasi Rak";

    const vis = document.createElement("div");
    vis.className = "decor-visual";
    vis.innerHTML = getDecorVisualHtml(kind, true);
    card.appendChild(vis);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "decor-del-btn";
    delBtn.title = "Hapus dekorasi";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });
    card.appendChild(delBtn);

    positionShelfMountedItem(card, item);
    attachShelfGadgetDrag(card, item, () => {
      if (kind === "desk_lamp") {
        item.decorState = !item.decorState;
        card.classList.toggle("is-lit", Boolean(item.decorState));
        saveBoardData();
      } else if (kind === "hourglass") {
        item.decorState = !item.decorState;
        card.classList.toggle("is-flipped", Boolean(item.decorState));
        saveBoardData();
      } else if (kind === "maneki_neko") {
        card.classList.remove("is-waving");
        void card.offsetWidth;
        card.classList.add("is-waving");
        setTimeout(() => card.classList.remove("is-waving"), 1150);
      }
    });
    return card;
  }

  function attachWhiteboardTaskReorder(rowEl, listEl, item, task) {
    if (task.done) return;
    rowEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest(".wb-task-btn")) return;
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      let isDragging = false;
      let targetTaskId = null;
      let dropAfter = false;

      function clearIndicators() {
        listEl.querySelectorAll(".wb-task-item.is-drop-before, .wb-task-item.is-drop-after").forEach((el) => {
          el.classList.remove("is-drop-before", "is-drop-after");
        });
      }

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!isDragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          isDragging = true;
          rowEl.classList.add("is-task-dragging");
        }
        if (!isDragging) return;

        let foundId = null;
        let foundAfter = false;
        const rows = listEl.querySelectorAll(".wb-task-item:not(.is-done)");
        for (const rEl of rows) {
          if (rEl.dataset.taskId === task.id) continue;
          const rect = rEl.getBoundingClientRect();
          if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
            foundId = rEl.dataset.taskId;
            foundAfter = ev.clientY > rect.top + rect.height / 2;
            break;
          }
        }
        if (foundId !== targetTaskId || foundAfter !== dropAfter) {
          clearIndicators();
          targetTaskId = foundId;
          dropAfter = foundAfter;
          if (foundId) {
            const tEl = listEl.querySelector(`.wb-task-item[data-task-id="${foundId}"]`);
            if (tEl) tEl.classList.add(foundAfter ? "is-drop-after" : "is-drop-before");
          }
        }
      }

      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      }

      function onUp() {
        cleanup();
        rowEl.classList.remove("is-task-dragging");
        clearIndicators();
        if (!isDragging) return;

        rowEl.dataset.suppressClick = "1";
        setTimeout(() => { delete rowEl.dataset.suppressClick; }, 60);

        if (targetTaskId && Array.isArray(item.tasks)) {
          const fromIdx = item.tasks.findIndex((t) => t.id === task.id);
          if (fromIdx === -1) return;
          const [moved] = item.tasks.splice(fromIdx, 1);
          let toIdx = item.tasks.findIndex((t) => t.id === targetTaskId);
          if (toIdx === -1) {
            item.tasks.splice(fromIdx, 0, moved);
            return;
          }
          if (dropAfter) toIdx += 1;
          item.tasks.splice(toIdx, 0, moved);
          const prevScroll = listEl.scrollTop;
          renderBoard(false);
          const newList = sceneLayerEl.querySelector(`.card[data-id="${item.id}"] .wb-list`);
          if (newList) newList.scrollTop = prevScroll;
          saveBoardData();
        }
      }

      function onCancel() {
        cleanup();
        rowEl.classList.remove("is-task-dragging");
        clearIndicators();
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
    });
  }

  const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };
  const PRIORITY_ORDER = ["", "high", "medium", "low"];
  const PRIORITY_META = {
    high: {
      label: "Prioritas Tinggi",
      sym: "▲",
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5L20 18H4Z" fill="currentColor"/></svg>',
    },
    medium: {
      label: "Prioritas Sedang",
      sym: "=",
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="7.5" width="16" height="3.2" rx="1.6" fill="currentColor"/><rect x="4" y="13.5" width="16" height="3.2" rx="1.6" fill="currentColor"/></svg>',
    },
    low: {
      label: "Prioritas Rendah",
      sym: "▼",
      svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19L4 6H20Z" fill="currentColor"/></svg>',
    },
  };

  function normalizePriority(val) {
    return val === "high" || val === "medium" || val === "low" ? val : "";
  }

  function sortWhiteboardTasks(tasks, sortMode) {
    const undone = tasks.filter((t) => !t.done);
    const done = tasks.filter((t) => t.done);
    if (sortMode === "priority") {
      undone.sort((a, b) => {
        const pa = PRIORITY_RANK[normalizePriority(a.priority)] || 0;
        const pb = PRIORITY_RANK[normalizePriority(b.priority)] || 0;
        if (pb !== pa) return pb - pa;
        const da = a.dueAt ? Date.parse(a.dueAt) : Number.POSITIVE_INFINITY;
        const db = b.dueAt ? Date.parse(b.dueAt) : Number.POSITIVE_INFINITY;
        return (Number.isFinite(da) ? da : Number.POSITIVE_INFINITY) - (Number.isFinite(db) ? db : Number.POSITIVE_INFINITY);
      });
    } else if (sortMode === "due") {
      undone.sort((a, b) => {
        const da = a.dueAt ? Date.parse(a.dueAt) : Number.POSITIVE_INFINITY;
        const db = b.dueAt ? Date.parse(b.dueAt) : Number.POSITIVE_INFINITY;
        const na = Number.isFinite(da) ? da : Number.POSITIVE_INFINITY;
        const nb = Number.isFinite(db) ? db : Number.POSITIVE_INFINITY;
        if (na !== nb) return na - nb;
        const pa = PRIORITY_RANK[normalizePriority(a.priority)] || 0;
        const pb = PRIORITY_RANK[normalizePriority(b.priority)] || 0;
        return pb - pa;
      });
    }
    return [...undone, ...done];
  }

  function cycleWhiteboardSortMode(boardId) {
    const wb = board && board.items.find((it) => it.id === boardId && it.type === "whiteboard");
    if (!wb) return;
    const modes = ["manual", "priority", "due"];
    const cur = modes.includes(wb.sortMode) ? wb.sortMode : "manual";
    const next = modes[(modes.indexOf(cur) + 1) % modes.length];
    wb.sortMode = next;
    renderBoard(false);
    saveBoardData();
    const label = next === "priority" ? "Urutkan: Prioritas" : next === "due" ? "Urutkan: Tenggat" : "Urutkan: Manual";
    showToast(label);
  }

  function createWhiteboardElement(item) {
    const tasks = Array.isArray(item.tasks) ? item.tasks : (item.tasks = []);
    const sortMode = item.sortMode === "priority" || item.sortMode === "due" ? item.sortMode : "manual";
    const orderedTasks = sortWhiteboardTasks(tasks, sortMode);
    const doneCount = orderedTasks.filter((t) => t.done).length;
    const wr = getItemPxRect(item);

    const card = document.createElement("article");
    card.className = "card card--whiteboard";
    card.dataset.id = item.id;
    card.style.left = `${wr.left}px`;
    card.style.top = `${wr.top}px`;
    card.style.width = `${wr.width}px`;
    card.style.height = `${wr.height}px`;

    const inner = document.createElement("div");
    inner.className = "card-inner";

    const header = document.createElement("header");
    header.className = "wb-header";
    header.title = "Drag dari header untuk memindahkan papan";

    const titleWrap = document.createElement("div");
    titleWrap.className = "wb-title-wrap";
    titleWrap.innerHTML = '<span class="wb-grip">⋮⋮</span>';
    const title = document.createElement("h3");
    title.className = "wb-title";
    title.textContent = item.title || "To-Do List";
    titleWrap.appendChild(title);

    const headerRight = document.createElement("div");
    headerRight.className = "wb-header-right";

    const sortBtn = document.createElement("button");
    sortBtn.type = "button";
    sortBtn.className = `wb-sort-btn${sortMode !== "manual" ? " is-active" : ""}`;
    sortBtn.textContent =
      sortMode === "priority" ? "↕ Prioritas" : sortMode === "due" ? "↕ Tenggat" : "↕ Manual";
    sortBtn.title = "Ganti urutan tugas: Manual → Prioritas → Tenggat";
    sortBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    sortBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      cycleWhiteboardSortMode(item.id);
    });
    headerRight.appendChild(sortBtn);

    if (doneCount > 0) {
      const clearDoneBtn = document.createElement("button");
      clearDoneBtn.type = "button";
      clearDoneBtn.className = "wb-clear-done-btn";
      clearDoneBtn.title = "Hapus semua tugas yang sudah selesai";
      clearDoneBtn.textContent = "Bersihkan";
      clearDoneBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      clearDoneBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        clearDoneWhiteboardTasks(item.id);
      });
      headerRight.appendChild(clearDoneBtn);
    }

    const counter = document.createElement("span");
    counter.className = "wb-counter";
    counter.textContent = `${doneCount}/${tasks.length}`;

    const headerActions = document.createElement("div");
    headerActions.className = "wb-header-actions";

    const editBoardBtn = document.createElement("button");
    editBoardBtn.type = "button";
    editBoardBtn.className = "card-action-btn";
    editBoardBtn.title = "Ubah judul papan";
    editBoardBtn.textContent = "✎";
    editBoardBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openEditWhiteboardModal(item.id);
    });

    const deleteBoardBtn = document.createElement("button");
    deleteBoardBtn.type = "button";
    deleteBoardBtn.className = "card-action-btn card-action-btn--delete";
    deleteBoardBtn.title = "Hapus whiteboard";
    deleteBoardBtn.textContent = "×";
    deleteBoardBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });

    headerActions.appendChild(editBoardBtn);
    headerActions.appendChild(deleteBoardBtn);
    headerRight.appendChild(counter);
    headerRight.appendChild(headerActions);
    header.appendChild(titleWrap);
    header.appendChild(headerRight);

    const listWrap = document.createElement("div");
    listWrap.className = "wb-list-wrap";

    const listEl = document.createElement("div");
    listEl.className = "wb-list";

    const scrollbarEl = document.createElement("div");
    scrollbarEl.className = "wb-scrollbar hidden";
    scrollbarEl.setAttribute("aria-label", "Scroll daftar tugas");

    const scrollUpBtn = document.createElement("button");
    scrollUpBtn.type = "button";
    scrollUpBtn.className = "wb-scroll-btn";
    scrollUpBtn.title = "Gulir ke atas";
    scrollUpBtn.textContent = "▲";

    const scrollTrack = document.createElement("div");
    scrollTrack.className = "wb-scroll-track";
    const scrollThumb = document.createElement("div");
    scrollThumb.className = "wb-scroll-thumb";
    scrollTrack.appendChild(scrollThumb);

    const scrollDownBtn = document.createElement("button");
    scrollDownBtn.type = "button";
    scrollDownBtn.className = "wb-scroll-btn";
    scrollDownBtn.title = "Gulir ke bawah";
    scrollDownBtn.textContent = "▼";

    scrollbarEl.appendChild(scrollUpBtn);
    scrollbarEl.appendChild(scrollTrack);
    scrollbarEl.appendChild(scrollDownBtn);

    function syncWbScrollbar() {
      const sh = listEl.scrollHeight;
      const ch = listEl.clientHeight;
      const maxScroll = sh - ch;
      if (maxScroll <= 2) {
        scrollbarEl.classList.add("hidden");
        return;
      }
      scrollbarEl.classList.remove("hidden");
      const trackH = Math.max(24, scrollTrack.clientHeight);
      const thumbH = Math.max(22, Math.round((ch / sh) * trackH));
      const maxTop = Math.max(0, trackH - thumbH);
      const ratio = maxScroll > 0 ? Math.max(0, Math.min(1, listEl.scrollTop / maxScroll)) : 0;
      scrollThumb.style.height = `${thumbH}px`;
      scrollThumb.style.transform = `translateY(${Math.round(ratio * maxTop)}px)`;
    }

    scrollUpBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    scrollUpBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      listEl.scrollTop = Math.max(0, listEl.scrollTop - 68);
      syncWbScrollbar();
    });

    scrollDownBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    scrollDownBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      listEl.scrollTop = Math.min(listEl.scrollHeight - listEl.clientHeight, listEl.scrollTop + 68);
      syncWbScrollbar();
    });

    scrollTrack.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const maxScroll = listEl.scrollHeight - listEl.clientHeight;
      if (maxScroll <= 0) return;

      const trackRect = scrollTrack.getBoundingClientRect();
      const thumbH = Math.max(22, scrollThumb.offsetHeight || 28);
      const maxTop = Math.max(1, trackRect.height - thumbH);

      const isThumb = e.target === scrollThumb;
      const startY = e.clientY;
      const startScrollTop = listEl.scrollTop;

      if (!isThumb) {
        const relY = Math.max(0, Math.min(maxTop, e.clientY - trackRect.top - thumbH / 2));
        listEl.scrollTop = (relY / maxTop) * maxScroll;
        syncWbScrollbar();
      }

      scrollThumb.classList.add("is-dragging");
      try { scrollTrack.setPointerCapture(e.pointerId); } catch (_) {}

      const anchorScroll = listEl.scrollTop;
      function onMove(ev) {
        const dy = ev.clientY - startY;
        const next = isThumb
          ? startScrollTop + (dy / maxTop) * maxScroll
          : anchorScroll + (dy / maxTop) * maxScroll;
        listEl.scrollTop = Math.max(0, Math.min(maxScroll, next));
        syncWbScrollbar();
      }
      function cleanup() {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        scrollThumb.classList.remove("is-dragging");
        try {
          if (scrollTrack.hasPointerCapture(e.pointerId)) scrollTrack.releasePointerCapture(e.pointerId);
        } catch (_) {}
      }
      function onUp() {
        cleanup();
      }
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });

    listEl.addEventListener("scroll", () => {
      syncWbScrollbar();
      syncInteractiveRects();
    }, { passive: true });
    requestAnimationFrame(syncWbScrollbar);
    setTimeout(syncWbScrollbar, 80);

    if (orderedTasks.length === 0) {
      const empty = document.createElement("div");
      empty.className = "wb-empty";
      empty.textContent = "Belum ada tugas. Tambahkan di bawah!";
      listEl.appendChild(empty);
    } else {
      for (const task of orderedTasks) {
        const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
        const hasSubs = subtasks.length > 0;
        const subDoneCount = hasSubs ? subtasks.filter((s) => s && s.done).length : 0;
        const isSubExpanded = hasSubs && expandedSubtaskIds.has(task.id);

        const toggleSubAccordion = () => {
          if (expandedSubtaskIds.has(task.id)) expandedSubtaskIds.delete(task.id);
          else expandedSubtaskIds.add(task.id);
          const prevScroll = listEl.scrollTop;
          renderBoard(false);
          const newList = sceneLayerEl.querySelector(`.card--whiteboard[data-id="${item.id}"] .wb-list`);
          if (newList) newList.scrollTop = prevScroll;
        };

        const row = document.createElement("div");
        row.className = `wb-task-item${task.done ? " is-done" : ""}${hasSubs ? " has-subtasks" : ""}${isSubExpanded ? " is-sub-expanded" : ""}`;
        row.dataset.boardId = item.id;
        row.dataset.taskId = task.id;
        row.title = hasSubs
          ? "Klik kotak centang untuk selesai • Klik teks/panah untuk buka/tutup sub-tugas"
          : task.done
          ? "Klik kotak centang untuk batalkan selesai"
          : "Klik kotak centang untuk selesai • Drag untuk atur urutan";
        row.addEventListener("click", (e) => {
          if (e.target.closest(".wb-task-btn") || e.target.closest(".wb-sub-toggle")) return;
          if (row.dataset.suppressClick) return;
          if (e.target.closest(".wb-checkbox")) {
            toggleWhiteboardTask(item.id, task.id);
            return;
          }
          if (hasSubs) {
            toggleSubAccordion();
          } else {
            toggleWhiteboardTask(item.id, task.id);
          }
        });
        attachWhiteboardTaskReorder(row, listEl, item, task);

        const box = document.createElement("button");
        box.type = "button";
        box.className = "wb-checkbox";
        box.setAttribute("role", "checkbox");
        box.setAttribute("aria-checked", String(Boolean(task.done)));
        box.title = task.done ? "Batalkan selesai" : "Tandai selesai";
        box.textContent = task.done ? "✓" : "";
        box.addEventListener("pointerdown", (e) => e.stopPropagation());

        const bodyEl = document.createElement("div");
        bodyEl.className = "wb-task-body";

        const textEl = document.createElement("span");
        textEl.className = "wb-task-text";
        textEl.textContent = task.text;
        bodyEl.appendChild(textEl);

        const prioKey = normalizePriority(task.priority);
        const dueInfo = getTaskDueInfo(task.dueAt);

        if (hasSubs || prioKey || dueInfo) {
          const metaRight = document.createElement("span");
          metaRight.className = "wb-task-meta-right";
          if (hasSubs) {
            const subBtn = document.createElement("button");
            subBtn.type = "button";
            subBtn.className = `wb-sub-toggle${subDoneCount === subtasks.length ? " is-all-done" : ""}`;
            subBtn.textContent = `${isSubExpanded ? "▾" : "▸"} ${subDoneCount}/${subtasks.length}`;
            subBtn.title = isSubExpanded ? "Sembunyikan sub-tugas" : "Lihat sub-tugas";
            subBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
            subBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              toggleSubAccordion();
            });
            metaRight.appendChild(subBtn);
          }
          if (prioKey && PRIORITY_META[prioKey]) {
            const pMeta = PRIORITY_META[prioKey];
            const prioEl = document.createElement("span");
            prioEl.className = `wb-prio-ico wb-prio-ico--${prioKey}`;
            prioEl.title = pMeta.label;
            prioEl.innerHTML = pMeta.svg;
            metaRight.appendChild(prioEl);
          }
          if (dueInfo) {
            const dueEl = document.createElement("span");
            dueEl.className = "wb-task-due";
            dueEl.innerHTML = renderTaskDueBadgeHtml(dueInfo);
            if (dueInfo.tooltip) dueEl.title = dueInfo.tooltip;
            metaRight.appendChild(dueEl);
            applyTaskDueClasses(row, task);
          }
          bodyEl.appendChild(metaRight);
        }

        const rowActions = document.createElement("div");
        rowActions.className = "wb-task-actions";

        const editTaskBtn = document.createElement("button");
        editTaskBtn.type = "button";
        editTaskBtn.className = "wb-task-btn";
        editTaskBtn.title = "Edit tugas";
        editTaskBtn.textContent = "✎";
        editTaskBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openEditTaskModal(item.id, task.id);
        });

        const delTaskBtn = document.createElement("button");
        delTaskBtn.type = "button";
        delTaskBtn.className = "wb-task-btn wb-task-btn--delete";
        delTaskBtn.title = "Hapus tugas";
        delTaskBtn.textContent = "×";
        delTaskBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          deleteWhiteboardTask(item.id, task.id);
        });

        rowActions.appendChild(editTaskBtn);
        rowActions.appendChild(delTaskBtn);
        row.appendChild(box);
        row.appendChild(bodyEl);
        row.appendChild(rowActions);
        listEl.appendChild(row);

        // Render daftar Sub-Tugas (Accordion) jika sedang dibuka
        if (isSubExpanded) {
          const subList = document.createElement("div");
          subList.className = "wb-subtask-list";
          for (const st of subtasks) {
            const subRow = document.createElement("div");
            subRow.className = `wb-subtask-row${st.done ? " is-done" : ""}`;
            subRow.title = st.done ? "Klik untuk batalkan selesai sub-tugas" : "Klik untuk menandai sub-tugas selesai";
            subRow.addEventListener("pointerdown", (e) => e.stopPropagation());
            subRow.addEventListener("click", (e) => {
              e.stopPropagation();
              toggleWhiteboardSubtask(item.id, task.id, st.id);
            });
            const subBox = document.createElement("button");
            subBox.type = "button";
            subBox.className = "wb-sub-checkbox";
            subBox.setAttribute("role", "checkbox");
            subBox.setAttribute("aria-checked", String(Boolean(st.done)));
            subBox.textContent = st.done ? "✓" : "";
            const subTxt = document.createElement("span");
            subTxt.className = "wb-subtask-text";
            subTxt.textContent = st.text;
            subRow.appendChild(subBox);
            subRow.appendChild(subTxt);
            subList.appendChild(subRow);
          }
          listEl.appendChild(subList);
        }
      }
    }

    const addForm = document.createElement("form");
    addForm.className = "wb-add-form";
    const addInput = document.createElement("input");
    addInput.type = "text";
    addInput.className = "wb-add-input";
    addInput.placeholder = "+ Tambah to-do...";
    addInput.maxLength = 160;

    const addBtn = document.createElement("button");
    addBtn.type = "submit";
    addBtn.className = "wb-add-btn";
    addBtn.textContent = "Tambah";

    addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = addInput.value.trim();
      if (!text) return;
      addWhiteboardTask(item.id, text);
    });

    addForm.appendChild(addInput);
    addForm.appendChild(addBtn);

    const tray = document.createElement("div");
    tray.className = "wb-tray";
    tray.setAttribute("aria-hidden", "true");
    tray.innerHTML =
      '<span class="wb-marker wb-marker--1"></span><span class="wb-marker wb-marker--2"></span><span class="wb-marker wb-marker--3"></span>';

    listWrap.appendChild(listEl);
    listWrap.appendChild(scrollbarEl);

    inner.appendChild(header);
    inner.appendChild(listWrap);
    inner.appendChild(addForm);
    inner.appendChild(tray);
    card.appendChild(inner);

    // Handle resize kuningan di pojok kanan bawah Whiteboard To-Do
    const wbResize = document.createElement("div");
    wbResize.className = "wb-resize-handle";
    wbResize.title = "Drag untuk mengatur ukuran Whiteboard To-Do";
    wbResize.textContent = "⤡";
    attachCardResize(wbResize, card, item, 4, 5);
    card.appendChild(wbResize);

    attachWhiteboardDrag(header, card, item);
    return card;
  }

  function createNoteElement(item) {
    const card = document.createElement("article");
    card.className = "card card--note";
    card.dataset.id = item.id;
    card.dataset.color = item.color || "mustard";

    const inner = document.createElement("div");
    inner.className = "card-inner";

    const clip = document.createElement("span");
    clip.className = "note-clothespin";
    clip.setAttribute("aria-hidden", "true");
    inner.appendChild(clip);

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const colorBtn = document.createElement("button");
    colorBtn.type = "button";
    colorBtn.className = "card-action-btn";
    colorBtn.title = "Ganti warna";
    colorBtn.textContent = "●";
    colorBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      cycleNoteColor(item.id);
    });

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "card-action-btn";
    editBtn.title = "Edit";
    editBtn.textContent = "✎";
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openEditNoteModal(item.id);
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "card-action-btn card-action-btn--delete";
    deleteBtn.title = "Hapus";
    deleteBtn.textContent = "×";
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });

    actions.appendChild(colorBtn);
    actions.appendChild(editBtn);
    actions.appendChild(deleteBtn);
    inner.appendChild(actions);

    const textEl = document.createElement("div");
    textEl.className = "note-text";
    textEl.innerHTML = sanitizeNoteHtml(item.text || "");
    inner.appendChild(textEl);

    // Info created/updated sesimple mungkin di bawah note
    const createdLabel = formatShortTimestamp(item.createdAt);
    const updatedLabel = formatShortTimestamp(item.updatedAt);
    if (createdLabel || updatedLabel) {
      const metaEl = document.createElement("div");
      metaEl.className = "note-meta";
      const isUpdated = updatedLabel && updatedLabel !== createdLabel;
      metaEl.textContent = isUpdated ? `✎ ${updatedLabel}` : createdLabel || updatedLabel;
      const tipParts = [];
      if (createdLabel) tipParts.push(`Dibuat: ${createdLabel}`);
      if (updatedLabel) tipParts.push(`Diubah: ${updatedLabel}`);
      metaEl.title = tipParts.join(" • ");
      inner.appendChild(metaEl);
    }

    card.appendChild(inner);
    card.addEventListener("dblclick", (e) => {
      if (e.target.closest("button")) return;
      e.stopPropagation();
      if (hasTauri() && !IS_OVERLAY) {
        window.__TAURI__.core
          .invoke("open_overlay", { action: { kind: "edit-note", id: item.id } })
          .catch(() => {});
      } else {
        openEditNoteModal(item.id);
      }
    });
    attachNoteDrag(card, item);
    return card;
  }

  function detectPolaroidRatio(w, h) {
    if (!w || !h) return "square";
    const r = w / h;
    if (r > 1.18) return "wide";
    if (r < 0.85) return "portrait";
    return "square";
  }

  function formatPolaroidRatioLabel(ratio) {
    if (ratio === "wide") return "Format otomatis: Instax Wide (Landscape)";
    if (ratio === "portrait") return "Format otomatis: Instax Mini (Portrait)";
    return "Format otomatis: Polaroid 1:1 (Square)";
  }

  function compressImageFileToDataUrl(file, maxSide = 600) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Gagal membaca file gambar"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Format gambar tidak didukung"));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          const ratio = detectPolaroidRatio(w, h);
          if (w > maxSide || h > maxSide) {
            const sc = maxSide / Math.max(w, h);
            w = Math.max(1, Math.round(w * sc));
            h = Math.max(1, Math.round(h * sc));
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve({ dataUrl: canvas.toDataURL("image/jpeg", 0.86), ratio });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function openPolaroidModalFromUI(polaroidId = null) {
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "polaroid", id: polaroidId } })
        .catch(() => {});
    } else {
      openPolaroidModal(polaroidId);
    }
  }

  function updatePolaroidPreviewUI() {
    if (!polaroidModalState) return;
    const hasImg = Boolean(polaroidModalState.imageData);
    const ratio = polaroidModalState.polaroidRatio || "square";
    const size = polaroidModalState.polaroidSize || "md";
    if (polaroidPreviewFrameEl) {
      polaroidPreviewFrameEl.dataset.ratio = ratio;
    }
    if (polaroidRatioBadgeEl) {
      polaroidRatioBadgeEl.textContent = formatPolaroidRatioLabel(ratio);
    }
    polaroidSizeBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.psize === size);
    });
    if (polaroidPreviewImgEl) {
      polaroidPreviewImgEl.src = hasImg ? polaroidModalState.imageData : "";
      polaroidPreviewImgEl.classList.toggle("hidden", !hasImg);
    }
    if (polaroidPreviewEmptyEl) {
      polaroidPreviewEmptyEl.classList.toggle("hidden", hasImg);
    }
    if (polaroidPreviewCaptionEl && polaroidCaptionInputEl) {
      polaroidPreviewCaptionEl.textContent = polaroidCaptionInputEl.value.trim() || "Momen manis...";
    }
  }

  function openPolaroidModal(polaroidId = null) {
    const existing = polaroidId
      ? board.items.find((it) => it.id === polaroidId && it.type === "polaroid")
      : null;
    polaroidModalState = {
      id: existing ? existing.id : null,
      imageData: existing ? existing.imageData || "" : "",
      polaroidRatio: (existing && existing.polaroidRatio) || "square",
      polaroidSize: (existing && existing.polaroidSize) || "md",
    };
    if (polaroidTitleEl) {
      polaroidTitleEl.textContent = existing ? "Edit Bingkai Foto Polaroid" : "Tambah Bingkai Foto Polaroid";
    }
    if (polaroidCaptionInputEl) {
      polaroidCaptionInputEl.value = existing ? existing.text || "" : "";
    }
    if (polaroidDeleteBtn) {
      polaroidDeleteBtn.classList.toggle("hidden", !existing);
    }
    if (polaroidFileInputEl) polaroidFileInputEl.value = "";
    updatePolaroidPreviewUI();
    if (polaroidBackdropEl) polaroidBackdropEl.classList.remove("hidden");
    if (polaroidCaptionInputEl) polaroidCaptionInputEl.focus();
  }

  function closePolaroidModal() {
    if (polaroidBackdropEl) polaroidBackdropEl.classList.add("hidden");
    polaroidModalState = null;
    maybeAutoReturnToWallpaper();
  }

  function handlePolaroidSubmit(e) {
    e.preventDefault();
    if (!polaroidModalState) return;
    const caption = polaroidCaptionInputEl ? polaroidCaptionInputEl.value.trim() : "";
    const imageData = polaroidModalState.imageData || "";
    const polaroidRatio = polaroidModalState.polaroidRatio || "square";
    const polaroidSize = polaroidModalState.polaroidSize || "md";

    if (polaroidModalState.id) {
      const item = board.items.find((it) => it.id === polaroidModalState.id && it.type === "polaroid");
      if (item) {
        item.text = caption;
        item.imageData = imageData || undefined;
        item.polaroidRatio = polaroidRatio;
        item.polaroidSize = polaroidSize;
      }
    } else {
      if (!board.strings.length) {
        showToast("Tambahkan tali rami terlebih dahulu untuk menggantung Polaroid");
        closePolaroidModal();
        return;
      }
      const { stringId, t } = pickBestStringAndT();
      board.items.push({
        id: generateId("pol"),
        type: "polaroid",
        text: caption,
        imageData: imageData || undefined,
        polaroidRatio,
        polaroidSize,
        stringId,
        t,
        slot: { col: 1, row: 1 },
        span: { w: 1, h: 1 },
      });
    }
    closePolaroidModal();
    renderBoard(true);
    saveBoardData();
  }

  function createPolaroidElement(item) {
    const ratio = item.polaroidRatio || "square";
    const size = item.polaroidSize || "md";
    const card = document.createElement("article");
    card.className = "card card--polaroid";
    card.dataset.id = item.id;
    card.dataset.ratio = ratio;
    card.dataset.size = size;
    card.title = "Drag sepanjang tali untuk memindahkan • Double-click / ✎ untuk ganti foto, ukuran & caption";

    const clip = document.createElement("div");
    clip.className = "polaroid-clip";
    clip.setAttribute("aria-hidden", "true");

    const inner = document.createElement("div");
    inner.className = "card-inner polaroid-inner";

    const actions = document.createElement("div");
    actions.className = "note-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "card-action-btn";
    editBtn.title = "Edit foto & caption";
    editBtn.textContent = "✎";
    editBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openPolaroidModalFromUI(item.id);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "card-action-btn card-action-btn--delete";
    delBtn.title = "Hapus Polaroid";
    delBtn.textContent = "×";
    delBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteItem(item.id);
    });

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    const photoBox = document.createElement("div");
    photoBox.className = "polaroid-photo";
    if (item.imageData) {
      const img = document.createElement("img");
      img.src = item.imageData;
      img.alt = item.text || "Foto Polaroid";
      img.draggable = false;
      if (!item.polaroidRatio) {
        img.addEventListener("load", () => {
          const detected = detectPolaroidRatio(img.naturalWidth, img.naturalHeight);
          item.polaroidRatio = detected;
          card.dataset.ratio = detected;
        });
      }
      photoBox.appendChild(img);
    } else {
      const empty = document.createElement("div");
      empty.className = "polaroid-empty";
      empty.innerHTML = '<span>📷</span><small>Klik ✎ pilih foto</small>';
      photoBox.appendChild(empty);
    }

    const cap = document.createElement("div");
    cap.className = "polaroid-caption";
    cap.textContent = item.text || "";

    inner.appendChild(actions);
    inner.appendChild(photoBox);
    inner.appendChild(cap);
    card.appendChild(clip);
    card.appendChild(inner);

    card.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      openPolaroidModalFromUI(item.id);
    });

    attachNoteDrag(card, item);
    return card;
  }

  /* =========================================================
     4. MID-CENTURY 3D FLIP CLOCK & REMINDER (SHAKE + SOUND)
     ========================================================= */
  let clockLastHh = "";
  let clockLastMm = "";
  let clockRinging = false;
  let clockRingInterval = null;
  let clockRingTimeout = null;
  const clockFiredAlarmKeys = new Set();

  function ensureClockAlarms(item) {
    if (!item) return [];
    if (!Array.isArray(item.alarms)) {
      item.alarms = [];
      if (item.alarmTime && !(item.alarmLabel && item.alarmLabel.startsWith("Timer "))) {
        item.alarms.push({
          id: generateId("alm"),
          time: item.alarmTime,
          label: item.alarmLabel || "Alarm",
          enabled: Boolean(item.alarmEnabled),
        });
      }
    }
    item.alarms.sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")));
    return item.alarms;
  }

  function getActiveAlertStyle() {
    const raw = board && board.settings && board.settings.alertStyle;
    return raw === "pill" ? "pill" : "notch";
  }

  function getLivingNotchVisibility() {
    if (!board || !board.settings) return "auto";
    const v = board.settings.livingNotchVisibility;
    if (v === "auto" || v === "always" || v === "off") return v;
    return board.settings.livingNotch === false ? "off" : "auto";
  }

  function getLivingNotchIdleMode() {
    if (!board || !board.settings) return "thin";
    return board.settings.livingNotchIdleMode === "clock" ? "clock" : "thin";
  }

  function isLivingNotchEnabled() {
    return getLivingNotchVisibility() !== "off";
  }

  function getNotchThemeMode() {
    return board && board.settings && board.settings.notchThemeMode === "stealth" ? "stealth" : "theme";
  }

  function applyNotchThemeModeUI() {
    const mode = getNotchThemeMode();
    if (livingNotchBackdropEl) livingNotchBackdropEl.dataset.notchTheme = mode;
    if (floatingAlertWrapEl) floatingAlertWrapEl.dataset.notchTheme = mode;
    notchThemeModeBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.notchTheme === mode);
    });
    if (notchThemeModeRowEl) {
      notchThemeModeRowEl.classList.toggle("is-disabled", !isLivingNotchEnabled());
    }
  }

  let lastSmtcPlayingMs = 0;
  let lastNotchIdleJson = "";
  let latestNotchIdleState = { mode: "thin", hasReleaseDot: false };

  function buildLivingNotchIdlePayload() {
    const now = new Date();
    const nowMs = now.getTime();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const clockText = `${hh}:${mm}`;
    const hasReleaseDot = Boolean(feedbackReleaseDotEl && !feedbackReleaseDotEl.classList.contains("hidden"));
    const idleMode = getLivingNotchIdleMode();
    const active = [];

    // Hitung statistik To-Do hari ini (progres bar + indikator tugas prioritas tinggi)
    let totalTasks = 0;
    let doneTasks = 0;
    let undoneCount = 0;
    let hasHighPriority = false;
    if (board && Array.isArray(board.items)) {
      for (const it of board.items) {
        if (it.type === "whiteboard" && Array.isArray(it.tasks)) {
          for (const t of it.tasks) {
            if (!t) continue;
            totalTasks++;
            if (t.done) {
              doneTasks++;
            } else {
              undoneCount++;
              if (normalizePriority(t.priority) === "high") hasHighPriority = true;
            }
          }
        }
      }
    }
    const todoPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    // P1: Timer / Pomodoro aktif di Flip Clock
    let timerProgress = null;
    const clockItem = board && board.items.find((it) => it.type === "clock");
    if (clockItem && clockItem.timerEndMs && clockItem.timerEndMs > nowMs) {
      const remMs = Math.max(0, clockItem.timerEndMs - nowMs);
      const remSec = Math.ceil(remMs / 1000);
      const m = Math.floor(remSec / 60);
      const s = remSec % 60;
      const totalMs = Math.max(remMs, Number(clockItem.timerTotalMs) || 25 * 60 * 1000);
      timerProgress = { kind: "timer", pct: Math.max(2, Math.min(100, Math.round((remMs / totalMs) * 100))) };
      active.push({
        kind: "timer",
        text: `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`,
        urgent: remSec <= 60,
      });
    }

    // P2: Meeting Google Calendar atau Catatan Kalender <= 15 menit lagi + cek agenda tersisa hari ini
    let soonestMeeting = null;
    let nextTodayAgenda = null;
    const todayYmd = toYmd(now);
    if (Array.isArray(calEvents)) {
      for (const ev of calEvents) {
        if (!ev || ev.allDay || !ev.start) continue;
        const startMs = Date.parse(ev.start);
        if (!Number.isFinite(startMs)) continue;
        const diffMs = startMs - nowMs;
        if (diffMs > 0 && eventDateKey(ev) === todayYmd) {
          if (!nextTodayAgenda || diffMs < nextTodayAgenda.diffMs) {
            nextTodayAgenda = {
              diffMs,
              time: formatEventStartShort(ev),
              title: ev.summary || "Meeting",
            };
          }
        }
        if (diffMs > 0 && diffMs <= 15 * 60 * 1000) {
          if (!soonestMeeting || diffMs < soonestMeeting.diffMs) {
            soonestMeeting = {
              diffMs,
              mins: Math.max(1, Math.ceil(diffMs / 60000)),
              title: ev.summary || "Meeting",
            };
          }
        }
      }
    }
    if (board && Array.isArray(board.items)) {
      for (const it of board.items) {
        if (it.type !== "calendar" || !Array.isArray(it.calendarNotes)) continue;
        for (const note of it.calendarNotes) {
          if (!note || note.done || note.date !== todayYmd || !note.time) continue;
          const startMs = Date.parse(`${todayYmd}T${note.time}:00`);
          if (!Number.isFinite(startMs)) continue;
          const diffMs = startMs - nowMs;
          if (diffMs > 0) {
            if (!nextTodayAgenda || diffMs < nextTodayAgenda.diffMs) {
              nextTodayAgenda = {
                diffMs,
                time: note.time,
                title: note.text || "Catatan",
              };
            }
          }
          if (diffMs > 0 && diffMs <= 15 * 60 * 1000) {
            if (!soonestMeeting || diffMs < soonestMeeting.diffMs) {
              soonestMeeting = {
                diffMs,
                mins: Math.max(1, Math.ceil(diffMs / 60000)),
                title: note.text || "Catatan",
              };
            }
          }
        }
      }
    }
    if (soonestMeeting) {
      active.push({
        kind: "meeting",
        text: `${soonestMeeting.mins}m • ${soonestMeeting.title}`,
        soon: soonestMeeting.mins <= 5,
      });
    }

    // P3: Musik sedang diputar (dengan grace 2 detik saat pause + live track progress bar)
    if (smtcState && smtcState.hasSession && smtcState.isPlaying && smtcState.title) {
      lastSmtcPlayingMs = nowMs;
    }
    const musicActive =
      smtcState &&
      smtcState.hasSession &&
      smtcState.title &&
      (smtcState.isPlaying || nowMs - lastSmtcPlayingMs < 2000);
    let musicProgress = null;
    if (musicActive) {
      const dur = Number(smtcState.durationSec) || 0;
      if (dur > 0) {
        const pos = getRealtimePositionSec();
        musicProgress = { kind: "music", pct: Math.max(2, Math.min(100, Math.round((pos / dur) * 100))) };
      }
      active.push({
        kind: "music",
        text: smtcState.title,
      });
    }

    const microDots = {
      meet: Boolean(nextTodayAgenda),
      high: hasHighPriority,
    };

    // P4: Multi-Aktif (Split 2 prioritas teratas)
    if (active.length >= 2) {
      return {
        mode: "split",
        primary: active[0],
        secondary: active[1],
        progress: timerProgress || musicProgress,
        microDots: null,
        hasReleaseDot,
        tall: true,
      };
    }

    // P1 / P2 / P3 Tunggal (khusus Musik + mode Jam/Always Show => tampilkan Jam Biasa + Musik!)
    if (active.length === 1) {
      const item = active[0];
      if (item.kind === "music" && (idleMode === "clock" || getLivingNotchVisibility() === "always")) {
        return {
          mode: "split",
          primary: { kind: "clock", text: clockText },
          secondary: item,
          progress: musicProgress,
          microDots: null,
          hasReleaseDot,
          tall: true,
        };
      }
      return {
        mode: item.kind === "timer" ? "timer" : "single",
        primary: item,
        secondary: null,
        progress: item.kind === "timer" ? timerProgress : item.kind === "music" ? musicProgress : null,
        microDots: null,
        hasReleaseDot,
        tall: true,
      };
    }

    // P0: Semua nonaktif — mode "clock" mendukung Smart Cycling (Jam+To-Do <-> Agenda Hari Ini tiap ~8 dtk) + Progress Bar + Micro Dots
    if (idleMode === "clock") {
      const todoProgress = totalTasks > 0 ? { kind: "todo", pct: todoPct } : null;
      const cyclePhase = Math.floor(nowMs / 8000) % 2;

      if (undoneCount > 0 && nextTodayAgenda && cyclePhase === 1) {
        return {
          mode: "single",
          primary: { kind: "agenda", text: `${nextTodayAgenda.time} • ${nextTodayAgenda.title}` },
          secondary: null,
          progress: todoProgress,
          microDots: null,
          hasReleaseDot,
          tall: true,
        };
      }
      if (undoneCount > 0) {
        return {
          mode: "split",
          primary: { kind: "clock", text: clockText },
          secondary: { kind: "todos", text: `${undoneCount} To-Do` },
          progress: todoProgress,
          microDots,
          hasReleaseDot,
          tall: true,
        };
      }
      return {
        mode: "clock",
        primary: { kind: "clock", text: clockText },
        secondary: null,
        progress: todoProgress,
        microDots,
        hasReleaseDot,
        tall: true,
      };
    }
    return {
      mode: "thin",
      primary: null,
      secondary: null,
      progress: null,
      microDots: null,
      hasReleaseDot,
      tall: false,
    };
  }

  function pushLivingNotchIdleState(force = false) {
    if (IS_OVERLAY || !hasTauri() || !board) return;
    if (!isLivingNotchEnabled()) return;
    const payload = buildLivingNotchIdlePayload();
    const json = JSON.stringify(payload);
    if (!force && json === lastNotchIdleJson) return;
    lastNotchIdleJson = json;
    window.__TAURI__.core
      .invoke("push_living_notch_idle_state", { payload, tall: Boolean(payload.tall) })
      .catch(() => {});
  }

  function renderIdleSegmentEl(el, seg) {
    if (!el) return;
    if (!seg) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    el.className = "notch-idle-seg";
    if (seg.kind === "clock") {
      el.classList.add("notch-idle-seg--clock");
      el.innerHTML = `<span class="notch-idle-txt">${escapeHtml(seg.text || "")}</span>`;
    } else if (seg.kind === "timer") {
      el.classList.add("notch-idle-seg--timer");
      if (seg.urgent) el.classList.add("notch-idle-seg--urgent");
      el.innerHTML = `<span class="notch-idle-txt">⏱ ${escapeHtml(seg.text || "")}</span>`;
    } else if (seg.kind === "meeting") {
      const dotCls = seg.soon ? "notch-idle-meet-dot notch-idle-meet-dot--soon" : "notch-idle-meet-dot";
      el.innerHTML = `<span class="${dotCls}"></span><span class="notch-idle-txt">${escapeHtml(seg.text || "")}</span>`;
    } else if (seg.kind === "agenda") {
      el.innerHTML = `<span class="notch-idle-meet-dot"></span><span class="notch-idle-txt">${escapeHtml(seg.text || "")}</span>`;
    } else if (seg.kind === "music") {
      el.innerHTML = `<span class="notch-eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="notch-idle-txt">${escapeHtml(seg.text || "")}</span>`;
    } else {
      el.innerHTML = `<span class="notch-idle-txt">${escapeHtml(seg.text || "")}</span>`;
    }
  }

  function applyLivingNotchIdleVisual(state) {
    if (!livingNotchHubEl) return;
    const st = state || latestNotchIdleState || { mode: "thin", hasReleaseDot: false };
    latestNotchIdleState = st;
    if (notchMailboxDotEl) {
      notchMailboxDotEl.classList.toggle("hidden", !st.hasReleaseDot);
    }
    if (notchIdleReleaseDotEl) {
      notchIdleReleaseDotEl.classList.toggle("hidden", !(st.mode === "thin" && st.hasReleaseDot));
    }

    livingNotchHubEl.classList.remove("is-idle-clock", "is-idle-timer", "is-idle-single", "is-idle-split");
    if (!livingNotchHubEl.classList.contains("is-expanded")) {
      if (st.mode === "clock") livingNotchHubEl.classList.add("is-idle-clock");
      else if (st.mode === "timer") livingNotchHubEl.classList.add("is-idle-timer");
      else if (st.mode === "single") livingNotchHubEl.classList.add("is-idle-single");
      else if (st.mode === "split") livingNotchHubEl.classList.add("is-idle-split");
    }

    if (notchIdleBarEl) {
      const hasBar = st.mode && st.mode !== "thin" && Boolean(st.primary);
      notchIdleBarEl.classList.toggle("hidden", !hasBar);
      if (hasBar) {
        renderIdleSegmentEl(notchIdlePrimaryEl, st.primary);
        const hasSec = st.mode === "split" && Boolean(st.secondary);
        if (notchIdleSepEl) notchIdleSepEl.classList.toggle("hidden", !hasSec);
        renderIdleSegmentEl(notchIdleSecondaryEl, hasSec ? st.secondary : null);
      }
    }

    // Micro status dots (hijau = agenda hari ini, merah = ada To-Do prioritas tinggi)
    if (notchIdleMicroDotsEl) {
      const md = st.microDots;
      const showMeet = Boolean(md && md.meet);
      const showHigh = Boolean(md && md.high);
      notchIdleMicroDotsEl.classList.toggle("hidden", !(showMeet || showHigh));
      if (notchMdotMeetEl) notchMdotMeetEl.classList.toggle("hidden", !showMeet);
      if (notchMdotHighEl) notchMdotHighEl.classList.toggle("hidden", !showHigh);
    }

    // Ultra-thin 2px progress bar di bibir bawah kapsul (To-Do / Musik / Timer)
    if (notchIdleProgressEl && notchIdleProgressFillEl) {
      const prog = st.progress;
      const showProg = Boolean(prog && typeof prog.pct === "number" && st.mode !== "thin");
      notchIdleProgressEl.classList.toggle("hidden", !showProg);
      if (showProg) {
        notchIdleProgressFillEl.style.width = `${Math.max(0, Math.min(100, prog.pct))}%`;
        notchIdleProgressFillEl.classList.remove("is-todo", "is-music", "is-timer");
        if (prog.kind === "music") notchIdleProgressFillEl.classList.add("is-music");
        else if (prog.kind === "timer") notchIdleProgressFillEl.classList.add("is-timer");
        else notchIdleProgressFillEl.classList.add("is-todo");
      }
    }
  }

  function syncLivingNotchSetting() {
    const vis = getLivingNotchVisibility();
    const idleMode = getLivingNotchIdleMode();
    notchVisBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.notchVis === vis);
    });
    notchThemeModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!board) return;
      if (!board.settings) board.settings = {};
      const nextMode = btn.dataset.notchTheme === "stealth" ? "stealth" : "theme";
      board.settings.notchThemeMode = nextMode;
      applyNotchThemeModeUI();
      saveBoardData();
      showToast(nextMode === "stealth" ? "Notch: Stealth Dark aktif" : "Notch: Mengikuti Tema Papan");
    });
  });
  notchIdleModeBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.notchIdle === idleMode);
    });
    if (notchIdleModeRowEl) {
      notchIdleModeRowEl.classList.toggle("is-disabled", vis === "off");
    }
    if (hasTauri()) {
      const idlePayload = !IS_OVERLAY ? buildLivingNotchIdlePayload() : null;
      const idleTall = idlePayload ? Boolean(idlePayload.tall) : idleMode === "clock";
      window.__TAURI__.core
        .invoke("set_living_notch_config", { visibility: vis, idleTall })
        .catch(() => {});
      if (!IS_OVERLAY && vis !== "off") {
        pushLivingNotchIdleState(true);
      }
    }
  }

  function syncAlertStyleUI() {
    const cur = getActiveAlertStyle();
    alertStyleBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.alertStyle === cur);
    });
    const vis = getLivingNotchVisibility();
    const idleMode = getLivingNotchIdleMode();
    notchVisBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.notchVis === vis);
    });
    notchThemeModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!board) return;
      if (!board.settings) board.settings = {};
      const nextMode = btn.dataset.notchTheme === "stealth" ? "stealth" : "theme";
      board.settings.notchThemeMode = nextMode;
      applyNotchThemeModeUI();
      saveBoardData();
      showToast(nextMode === "stealth" ? "Notch: Stealth Dark aktif" : "Notch: Mengikuti Tema Papan");
    });
  });
  notchIdleModeBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.notchIdle === idleMode);
    });
    if (notchIdleModeRowEl) {
      notchIdleModeRowEl.classList.toggle("is-disabled", vis === "off");
    }
  }

  function buildLivingNotchSnapshot() {
    const nowMs = Date.now();
    // 1. Timer aktif di Flip Clock (jika ada)
    let timerInfo = null;
    const clockItem = board && board.items.find((it) => it.type === "clock");
    if (clockItem && clockItem.timerEndMs && clockItem.timerEndMs > nowMs) {
      const remSec = Math.max(0, Math.ceil((clockItem.timerEndMs - nowMs) / 1000));
      const m = Math.floor(remSec / 60);
      const s = remSec % 60;
      timerInfo = {
        label: clockItem.timerLabel || "Timer",
        text: `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`,
      };
    }

    // 2. Agenda terdekat hari ini (Google Calendar atau catatan manual hari ini)
    let nextAgenda = null;
    const todayYmd = toYmd(new Date());
    const candidates = [];

    if (Array.isArray(calEvents)) {
      for (const ev of calEvents) {
        if (!ev || !ev.start) continue;
        if (eventDateKey(ev) !== todayYmd) continue;
        const startMs = ev.allDay ? nowMs : Date.parse(ev.start);
        if (!Number.isFinite(startMs)) continue;
        if (!ev.allDay && startMs + 30 * 60 * 1000 < nowMs) continue; // sudah lewat >30 mnt
        candidates.push({
          sortMs: startMs,
          time: ev.allDay ? "Seharian" : formatEventStartShort(ev),
          title: ev.summary || "Agenda",
          meetUrl: ev.meetUrl || "",
          source: "Google Calendar",
        });
      }
    }
    if (board && Array.isArray(board.items)) {
      for (const it of board.items) {
        if (it.type !== "calendar" || !Array.isArray(it.calendarNotes)) continue;
        for (const note of it.calendarNotes) {
          if (!note || note.done || note.date !== todayYmd) continue;
          let sortMs = nowMs + 12 * 3600 * 1000;
          if (note.time) {
            const parsed = Date.parse(`${todayYmd}T${note.time}:00`);
            if (Number.isFinite(parsed)) sortMs = parsed;
          }
          candidates.push({
            sortMs,
            time: note.time || "Hari ini",
            title: note.text || "Catatan Kalender",
            meetUrl: "",
            source: "Catatan Kalender",
          });
        }
      }
    }
    candidates.sort((a, b) => a.sortMs - b.sortMs);
    if (candidates.length > 0) {
      nextAgenda = candidates[0];
    }

    // 3. Hitung jumlah To-Do yang belum selesai + kirim semua tugas belum selesai (urut Prioritas, lengkap dengan subtasks)
    let undoneTodos = 0;
    const topTasks = [];
    if (board && Array.isArray(board.items)) {
      for (const it of board.items) {
        if (it.type === "whiteboard" && Array.isArray(it.tasks)) {
          const sorted = sortWhiteboardTasks(it.tasks, "priority");
          for (const t of sorted) {
            if (!t || t.done) continue;
            undoneTodos++;
            const subs = Array.isArray(t.subtasks)
              ? t.subtasks.map((s) => ({ id: s.id, text: s.text || "", done: Boolean(s.done) }))
              : [];
            topTasks.push({
              id: t.id,
              boardId: it.id,
              text: t.text || "",
              priority: normalizePriority(t.priority),
              subtasks: subs,
              subDone: subs.filter((s) => s.done).length,
              subTotal: subs.length,
            });
          }
        }
      }
    }

    // 4. Daftar alarm aktif Flip Clock (untuk tab Fokus)
    const activeAlarms = [];
    if (clockItem) {
      const alms = ensureClockAlarms(clockItem);
      for (const a of alms) {
        if (a && a.enabled) {
          activeAlarms.push({ time: a.time || "", label: a.label || "Alarm" });
        }
      }
    }

    return {
      style: getActiveAlertStyle(),
      undoneTodos,
      topTasks,
      alarms: activeAlarms,
      defaultTab: timerInfo ? "focus" : "home",
      smtc: {
        hasSession: Boolean(smtcState.hasSession),
        title: smtcState.title || "",
        artist: smtcState.artist || "",
        isPlaying: Boolean(smtcState.isPlaying),
        thumbnail: smtcState.thumbnail || null,
      },
      timer: timerInfo,
      nextAgenda,
    };
  }

  function renderLivingNotchMusic(smtc) {
    const has = Boolean(smtc && smtc.hasSession && smtc.title);
    if (notchMusicTitleEl) {
      notchMusicTitleEl.textContent = has ? smtc.title : "Tidak ada musik";
    }
    if (notchMusicArtistEl) {
      notchMusicArtistEl.textContent = has
        ? smtc.artist || "Sedang diputar"
        : "Putar di YouTube Music / Spotify";
    }
    if (notchBtnPlay) {
      notchBtnPlay.textContent = has && smtc.isPlaying ? "❚❚" : "▶";
    }
    if (notchMusicArtEl) {
      const svgVinyl = notchMusicArtEl.querySelector(".notch-svg-vinyl");
      if (has && smtc.thumbnail) {
        notchMusicArtEl.style.backgroundImage = `url("${smtc.thumbnail}")`;
        if (svgVinyl) svgVinyl.style.display = "none";
      } else {
        notchMusicArtEl.style.backgroundImage = "";
        if (svgVinyl) svgVinyl.style.display = "";
      }
    }
  }

  let notchAutoHideTimer = null;
  let notchCollapseTimer = null;
  let notchOpenedAtMs = 0;

  function isPointInNotchGraceZone(clientX, clientY) {
    if (!livingNotchHubEl) return false;
    const rect = livingNotchHubEl.getBoundingClientRect();
    const pad = 16;
    if (
      clientX >= rect.left - pad &&
      clientX <= rect.right + pad &&
      clientY >= 0 &&
      clientY <= rect.bottom + pad
    ) {
      return true;
    }
    // Saat masih dalam animasi melebar (420ms pertama), izinkan kursor bergerak ke area target box
    if (Date.now() - notchOpenedAtMs < 420) {
      const cx = window.innerWidth / 2;
      if (Math.abs(clientX - cx) <= 235 && clientY >= 0 && clientY <= 245) {
        return true;
      }
    }
    return false;
  }

  function cancelNotchAutoHide() {
    if (notchAutoHideTimer) {
      clearTimeout(notchAutoHideTimer);
      notchAutoHideTimer = null;
    }
  }

  function scheduleNotchAutoHide(delayMs = 240) {
    if (!livingNotchHubEl || !livingNotchHubEl.classList.contains("is-expanded")) return;
    if (notchTodoInputEl && document.activeElement === notchTodoInputEl) return;
    cancelNotchAutoHide();
    notchAutoHideTimer = setTimeout(() => {
      notchAutoHideTimer = null;
      closeLivingNotchHub(false);
    }, delayMs);
  }

  function showLivingNotchIdlePill() {
    if (!IS_OVERLAY || !livingNotchBackdropEl || !livingNotchHubEl) return;
    cancelNotchAutoHide();
    if (notchCollapseTimer) {
      clearTimeout(notchCollapseTimer);
      notchCollapseTimer = null;
    }
    const rawTheme = board && board.settings && board.settings.theme ? board.settings.theme : "retro";
    document.body.dataset.theme = THEME_LABELS[rawTheme] ? rawTheme : "retro";
    livingNotchBackdropEl.dataset.alertStyle = getActiveAlertStyle();
    applyNotchThemeModeUI();
    livingNotchBackdropEl.classList.remove("is-expanded");
    livingNotchHubEl.classList.remove("is-expanded");
    if (isLivingNotchEnabled()) {
      livingNotchBackdropEl.classList.add("is-idle");
      livingNotchBackdropEl.classList.remove("hidden");
      applyLivingNotchIdleVisual(latestNotchIdleState);
    } else {
      livingNotchBackdropEl.classList.remove("is-idle");
      livingNotchBackdropEl.classList.add("hidden");
    }
  }

  function switchNotchTab(tabKey) {
    const active = tabKey === "tasks" || tabKey === "focus" ? tabKey : "home";
    if (notchPaneHomeEl) notchPaneHomeEl.classList.toggle("hidden", active !== "home");
    if (notchPaneTasksEl) notchPaneTasksEl.classList.toggle("hidden", active !== "tasks");
    if (notchPaneFocusEl) notchPaneFocusEl.classList.toggle("hidden", active !== "focus");
    notchTabBtns.forEach((btn) => {
      const match = btn.dataset.notchTab === active;
      btn.classList.toggle("active", match);
      btn.setAttribute("aria-selected", String(match));
    });
  }

  function renderNotchTasksPane(tasks, totalUndone) {
    if (notchTabTasksCntEl) {
      const cnt = Number(totalUndone) || 0;
      notchTabTasksCntEl.textContent = String(cnt);
      notchTabTasksCntEl.classList.toggle("hidden", cnt <= 0);
    }
    if (!notchTasksListEl) return;
    notchTasksListEl.innerHTML = "";
    const list = Array.isArray(tasks) ? tasks : [];
    if (list.length === 0) {
      notchTasksListEl.innerHTML = '<div class="notch-empty-msg">Semua tugas sudah selesai! 🎉</div>';
      return;
    }
    for (const t of list) {
      const wrap = document.createElement("div");
      wrap.className = "notch-task-wrap";
      const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
      const hasSubs = subs.length > 0;

      const row = document.createElement("div");
      row.className = "notch-task-row";
      row.title = hasSubs ? "Klik kotak untuk selesai • Klik teks untuk lihat sub-tugas" : "Klik untuk menandai selesai";

      const chk = document.createElement("span");
      chk.className = "notch-task-chk";
      chk.title = "Tandai selesai";

      const txt = document.createElement("span");
      txt.className = "notch-task-txt";
      txt.textContent = t.text || "";

      row.appendChild(chk);
      row.appendChild(txt);

      let subListEl = null;
      let subBadgeEl = null;
      if (hasSubs) {
        subBadgeEl = document.createElement("span");
        subBadgeEl.className = "notch-task-sub";
        subBadgeEl.textContent = `▸ ${t.subDone}/${t.subTotal}`;
        row.appendChild(subBadgeEl);

        subListEl = document.createElement("div");
        subListEl.className = "notch-subtask-list hidden";
        for (const st of subs) {
          const sRow = document.createElement("div");
          sRow.className = `notch-subtask-row${st.done ? " is-done" : ""}`;
          const sChk = document.createElement("span");
          sChk.className = "notch-subtask-chk";
          sChk.textContent = st.done ? "✓" : "";
          const sTxt = document.createElement("span");
          sTxt.className = "notch-subtask-txt";
          sTxt.textContent = st.text || "";
          sRow.appendChild(sChk);
          sRow.appendChild(sTxt);
          sRow.addEventListener("click", (e) => {
            e.stopPropagation();
            st.done = !st.done;
            sRow.classList.toggle("is-done", st.done);
            sChk.textContent = st.done ? "✓" : "";
            const doneNow = subs.filter((x) => x.done).length;
            const isOpen = !subListEl.classList.contains("hidden");
            if (subBadgeEl) subBadgeEl.textContent = `${isOpen ? "▾" : "▸"} ${doneNow}/${subs.length}`;
            if (hasTauri()) {
              window.__TAURI__.core
                .invoke("emit_clock_action", {
                  action: { kind: "toggle-subtask", boardId: t.boardId, taskId: t.id, subId: st.id },
                })
                .catch(() => {});
            }
          });
          subListEl.appendChild(sRow);
        }
      }

      if (t.priority && PRIORITY_META[t.priority]) {
        const pSpan = document.createElement("span");
        pSpan.className = `wb-prio-ico wb-prio-ico--${t.priority}`;
        pSpan.innerHTML = PRIORITY_META[t.priority].svg;
        row.appendChild(pSpan);
      }

      const markDone = () => {
        if (hasTauri()) {
          window.__TAURI__.core
            .invoke("emit_clock_action", { action: { kind: "complete-task", boardId: t.boardId, taskId: t.id } })
            .catch(() => {});
        }
        wrap.style.opacity = "0.35";
        wrap.style.pointerEvents = "none";
        chk.textContent = "✓";
      };

      chk.addEventListener("click", (e) => {
        e.stopPropagation();
        markDone();
      });

      row.addEventListener("click", () => {
        if (hasSubs && subListEl) {
          const willOpen = subListEl.classList.contains("hidden");
          subListEl.classList.toggle("hidden", !willOpen);
          const doneNow = subs.filter((x) => x.done).length;
          if (subBadgeEl) subBadgeEl.textContent = `${willOpen ? "▾" : "▸"} ${doneNow}/${subs.length}`;
        } else {
          markDone();
        }
      });

      wrap.appendChild(row);
      if (subListEl) wrap.appendChild(subListEl);
      notchTasksListEl.appendChild(wrap);
    }
  }

  function renderNotchFocusPane(timerInfo, alarms) {
    if (notchFocusTimeEl) {
      notchFocusTimeEl.textContent = timerInfo && timerInfo.text ? `⏱ ${timerInfo.text}` : "Siap Fokus";
    }
    if (notchFocusLabelEl) {
      notchFocusLabelEl.textContent =
        timerInfo && timerInfo.label ? timerInfo.label : "Pilih durasi Pomodoro di bawah";
    }
    if (notchFocusStopBtn) {
      notchFocusStopBtn.classList.toggle("hidden", !(timerInfo && timerInfo.text));
    }
    if (notchFocusAlarmsEl) {
      const list = Array.isArray(alarms) ? alarms : [];
      if (list.length === 0) {
        notchFocusAlarmsEl.textContent = "Tidak ada alarm harian aktif";
      } else {
        const preview = list.slice(0, 3).map((a) => `🔔 ${a.time} ${a.label}`).join("  •  ");
        notchFocusAlarmsEl.textContent = preview;
      }
    }
  }

  function openLivingNotchHub(snapshot) {
    if (!livingNotchBackdropEl || !livingNotchHubEl) return;
    cancelNotchAutoHide();
    if (notchCollapseTimer) {
      clearTimeout(notchCollapseTimer);
      notchCollapseTimer = null;
    }
    const snap = snapshot || {};
    livingNotchBackdropEl.dataset.alertStyle = snap.style || getActiveAlertStyle();
    applyNotchThemeModeUI();
    renderLivingNotchMusic(snap.smtc || smtcState);

    // Header strip: Jam & Tanggal live + Timer + Counter To-Do
    if (notchStripClockEl) {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      const dayName = (DAY_NAMES_ID[now.getDay()] || "").slice(0, 3);
      const monName = SHORT_MONTHS_ID[now.getMonth()] || "";
      notchStripClockEl.textContent = `${hh}:${mm} • ${dayName}, ${now.getDate()} ${monName}`;
    }
    if (notchStripTimerEl) {
      if (snap.timer && snap.timer.text) {
        notchStripTimerEl.textContent = `⏱ ${snap.timer.text}`;
        notchStripTimerEl.classList.remove("hidden");
      } else {
        notchStripTimerEl.classList.add("hidden");
      }
    }
    if (notchStripTodosEl) {
      const cnt = Number(snap.undoneTodos) || 0;
      if (cnt > 0) {
        notchStripTodosEl.textContent = `${cnt} To-Do`;
        notchStripTodosEl.classList.remove("hidden");
      } else {
        notchStripTodosEl.classList.add("hidden");
      }
    }

    const ag = snap.nextAgenda;
    notchMeetUrl = (ag && ag.meetUrl) || "";
    if (notchAgendaRowEl) {
      notchAgendaRowEl.classList.toggle("is-empty", !ag);
    }
    if (notchAgendaTitleEl) {
      notchAgendaTitleEl.textContent = ag ? `${ag.time} • ${ag.title}` : "Tidak ada agenda mendatang hari ini";
    }
    if (notchAgendaSubEl) {
      if (ag && ag.source) {
        notchAgendaSubEl.textContent = ag.source;
        notchAgendaSubEl.classList.remove("hidden");
      } else {
        notchAgendaSubEl.textContent = "";
        notchAgendaSubEl.classList.add("hidden");
      }
    }
    if (notchAgendaMeetBtn) {
      notchAgendaMeetBtn.classList.toggle("hidden", !notchMeetUrl);
    }
    if (notchTodoInputEl) notchTodoInputEl.value = "";
    renderNotchTasksPane(snap.topTasks, snap.undoneTodos);
    renderNotchFocusPane(snap.timer, snap.alarms);
    switchNotchTab(snap.defaultTab || "home");

    notchOpenedAtMs = Date.now();
    livingNotchBackdropEl.classList.remove("hidden");
    livingNotchBackdropEl.classList.remove("is-idle");
    livingNotchHubEl.classList.remove("is-idle-clock", "is-idle-timer", "is-idle-single", "is-idle-split");
    // Force reflow sekali jika baru muncul, lalu langsung melebar mulus
    void livingNotchHubEl.offsetWidth;
    livingNotchBackdropEl.classList.add("is-expanded");
    livingNotchHubEl.classList.add("is-expanded");
  }

  function closeLivingNotchHub(immediate = false) {
    cancelNotchAutoHide();
    if (!livingNotchBackdropEl || !livingNotchHubEl) return;
    if (!livingNotchHubEl.classList.contains("is-expanded")) {
      showLivingNotchIdlePill();
      maybeAutoReturnToWallpaper();
      return;
    }
    livingNotchBackdropEl.classList.remove("is-expanded");
    livingNotchHubEl.classList.remove("is-expanded");
    if (notchCollapseTimer) clearTimeout(notchCollapseTimer);
    notchCollapseTimer = setTimeout(() => {
      notchCollapseTimer = null;
      showLivingNotchIdlePill();
      maybeAutoReturnToWallpaper();
    }, immediate ? 180 : 270);
  }

  function showFloatingAlertPopup(payload) {
    const data = payload || {};
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "alert", ...data } })
        .catch(() => {});
      return;
    }
    if (!floatingAlertWrapEl) return;
    activeAlertState = data;
    floatingAlertWrapEl.dataset.alertStyle = data.style || getActiveAlertStyle();
    floatingAlertWrapEl.dataset.notchTheme = getNotchThemeMode();
    if (floatingAlertIconEl) floatingAlertIconEl.textContent = data.icon || "🔔";
    if (floatingAlertTitleEl) floatingAlertTitleEl.textContent = data.title || "Pengingat";
    if (floatingAlertTimeEl) {
      const now = new Date();
      const nowStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      floatingAlertTimeEl.textContent = data.time || nowStr;
    }
    if (floatingAlertDescEl) floatingAlertDescEl.textContent = data.desc || "Waktunya pengingat!";
    if (floatingAlertPrimaryBtn) {
      const hasPrimary = Boolean(data.primaryLabel && data.primaryAction);
      floatingAlertPrimaryBtn.classList.toggle("hidden", !hasPrimary);
      if (hasPrimary) {
        floatingAlertPrimaryBtn.textContent = data.primaryLabel;
        floatingAlertPrimaryBtn.classList.remove("alert-act-btn--meet", "alert-act-btn--done");
        if (data.primaryVariant === "meet") floatingAlertPrimaryBtn.classList.add("alert-act-btn--meet");
        if (data.primaryVariant === "done") floatingAlertPrimaryBtn.classList.add("alert-act-btn--done");
      }
    }
    if (floatingAlertStopBtn) {
      floatingAlertStopBtn.textContent = data.stopLabel || "Matikan";
    }
    if (floatingAlertSnoozeBtn) {
      floatingAlertSnoozeBtn.classList.toggle("hidden", data.allowSnooze === false);
    }
    floatingAlertWrapEl.classList.remove("hidden");
  }

  function closeFloatingAlertPopup() {
    if (floatingAlertWrapEl) floatingAlertWrapEl.classList.add("hidden");
    activeAlertState = null;
    maybeAutoReturnToWallpaper();
  }

  function playFlipClockChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i % 2 === 0 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.18);
      });
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 1400);
    } catch (_) {}
  }

  function startClockRinging(reasonText = "Reminder!", meta = {}) {
    stopClockRinging();
    clockRinging = true;
    document.querySelectorAll(".card--clock").forEach((el) => {
      el.classList.add("is-ringing");
    });
    playFlipClockChime();
    clockRingInterval = setInterval(() => {
      if (clockRinging) playFlipClockChime();
    }, 2200);
    clockRingTimeout = setTimeout(() => {
      stopClockRinging();
    }, 45000);
    showToast(`⏰ ${reasonText}`);
    showFloatingAlertPopup({
      icon: meta.icon || "⏰",
      title: meta.title || "Pengingat Flip Clock",
      desc: reasonText,
      time: meta.time || "",
      clockId: meta.clockId || null,
      allowSnooze: true,
    });
  }

  function stopClockRinging() {
    clockRinging = false;
    if (clockRingInterval) { clearInterval(clockRingInterval); clockRingInterval = null; }
    if (clockRingTimeout) { clearTimeout(clockRingTimeout); clockRingTimeout = null; }
    document.querySelectorAll(".card--clock").forEach((el) => {
      el.classList.remove("is-ringing");
    });
    tickFlipClocks();
  }

  function addNewClockWidget() {
    const firstShelf = board.items.find((it) => it.type === "shelf");
    if (!firstShelf) {
      showToast("Tambahkan Papan Rak Kayu terlebih dahulu untuk menaruh Flip Clock");
      return;
    }
    if (board.items.some((it) => it.type === "clock")) {
      showToast("Flip Clock sudah ada di rak kayu Anda (maksimal 1)");
      return;
    }
    board.items.push({
      id: generateId("clk"),
      type: "clock",
      title: "Flip Clock",
      alarms: [],
      timerEndMs: null,
      timerLabel: null,
      shelfId: firstShelf.id,
      shelfOffset: 0.72,
      slot: { col: 0, row: 0 },
      span: { w: 2, h: 2 },
    });
    renderBoard(false);
    saveBoardData();
  }

  function openClockModalFromUI(clockId) {
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "clock", id: clockId } })
        .catch(() => {});
    } else {
      openClockModal(clockId);
    }
  }

  function renderClockAlarmsList(item) {
    if (!clockAlarmsListEl) return;
    const alarms = ensureClockAlarms(item);
    const activeCount = alarms.filter((a) => a.enabled).length;
    if (clockAlarmsCountEl) {
      clockAlarmsCountEl.textContent = activeCount > 0 ? `${activeCount} aktif` : "Belum ada";
    }
    clockAlarmsListEl.innerHTML = "";
    if (!alarms.length) {
      clockAlarmsListEl.innerHTML = '<div class="clock-alarms-empty">Belum ada alarm harian — tambahkan jam & label di atas</div>';
      return;
    }
    for (const alm of alarms) {
      const row = document.createElement("div");
      row.className = `clock-alarm-row${alm.enabled ? "" : " is-off"}`;

      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.checked = Boolean(alm.enabled);
      toggle.title = alm.enabled ? "Matikan alarm ini" : "Aktifkan alarm ini";
      toggle.addEventListener("change", () => {
        alm.enabled = toggle.checked;
        renderClockAlarmsList(item);
        saveBoardData();
      });

      const timeEl = document.createElement("span");
      timeEl.className = "clock-alarm-row-time";
      timeEl.textContent = alm.time;

      const labelEl = document.createElement("span");
      labelEl.className = "clock-alarm-row-label";
      labelEl.textContent = alm.label || "Alarm";
      labelEl.title = alm.label || "Alarm";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "clock-alarm-row-del";
      delBtn.title = "Hapus alarm";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", () => {
        item.alarms = item.alarms.filter((a) => a.id !== alm.id);
        renderClockAlarmsList(item);
        saveBoardData();
      });

      row.appendChild(toggle);
      row.appendChild(timeEl);
      row.appendChild(labelEl);
      row.appendChild(delBtn);
      clockAlarmsListEl.appendChild(row);
    }
  }

  function syncClockModalTimerUI(item) {
    const endMs = item && typeof item.timerEndMs === "number" ? item.timerEndMs : 0;
    const remSec = endMs > Date.now() ? Math.ceil((endMs - Date.now()) / 1000) : 0;
    if (clockTimerStatusEl) {
      if (remSec > 0) {
        const tm = String(Math.floor(remSec / 60)).padStart(2, "0");
        const ts = String(remSec % 60).padStart(2, "0");
        clockTimerStatusEl.textContent = `⏱ ${tm}:${ts} (${item.timerLabel || "Timer"})`;
      } else {
        clockTimerStatusEl.textContent = "Siap";
      }
    }
    if (clockTimerStopBtn) {
      clockTimerStopBtn.classList.toggle("hidden", remSec <= 0);
    }
  }

  function addClockAlarmFromModal() {
    const item = board.items.find((it) => it.id === clockModalItemId && it.type === "clock");
    if (!item) return;
    const timeVal = (clockAlarmTimeEl && clockAlarmTimeEl.value) || "";
    if (!timeVal) {
      showToast("Pilih jam alarm terlebih dahulu");
      return;
    }
    const labelVal = (clockAlarmLabelEl && clockAlarmLabelEl.value.trim()) || "Reminder";
    const alarms = ensureClockAlarms(item);
    alarms.push({
      id: generateId("alm"),
      time: timeVal,
      label: labelVal,
      enabled: true,
    });
    if (clockAlarmLabelEl) clockAlarmLabelEl.value = "";
    renderClockAlarmsList(item);
    saveBoardData();
    showToast(`🔔 Alarm ${timeVal} (${labelVal}) ditambahkan`);
  }

  function openClockModal(clockId) {
    const item = board.items.find((it) => it.id === clockId && it.type === "clock")
      || board.items.find((it) => it.type === "clock");
    if (!item) {
      maybeAutoReturnToWallpaper();
      return;
    }
    clockModalItemId = item.id;
    if (clockAlarmTimeEl) clockAlarmTimeEl.value = "09:00";
    if (clockAlarmLabelEl) clockAlarmLabelEl.value = "";
    renderClockAlarmsList(item);
    syncClockModalTimerUI(item);
    if (clockBackdropEl) clockBackdropEl.classList.remove("hidden");
  }

  function closeClockModal() {
    if (clockBackdropEl) clockBackdropEl.classList.add("hidden");
    clockModalItemId = null;
    maybeAutoReturnToWallpaper();
  }

  function handleClockSubmit(e) {
    e.preventDefault();
    if (clockAlarmLabelEl && clockAlarmLabelEl.value.trim()) {
      addClockAlarmFromModal();
    } else {
      closeClockModal();
    }
  }

  function updateFlipDigit(tileEl, nextVal) {
    if (!tileEl) return;
    const prevVal = tileEl.dataset.val || "";
    if (prevVal === nextVal) return;
    tileEl.dataset.val = nextVal;
    const topEl = tileEl.querySelector(".flip-top span");
    const botEl = tileEl.querySelector(".flip-bottom span");
    if (topEl) topEl.textContent = nextVal;
    if (botEl) botEl.textContent = nextVal;
    if (prevVal) {
      tileEl.classList.remove("is-flipping");
      void tileEl.offsetWidth;
      tileEl.classList.add("is-flipping");
      setTimeout(() => tileEl.classList.remove("is-flipping"), 420);
    }
  }

  function tickFlipClocks() {
    if (IS_OVERLAY || !board) return;
    const clockCards = document.querySelectorAll(".card--clock");
    if (!clockCards.length) return;

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const hmStr = `${hh}:${mm}`;
    const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${hmStr}`;

    clockCards.forEach((card) => {
      const item = board.items.find((it) => it.id === card.dataset.id && it.type === "clock");
      updateFlipDigit(card.querySelector(".flip-tile--hh"), hh);
      updateFlipDigit(card.querySelector(".flip-tile--mm"), mm);
      if (!item) return;

      // 1. Cek Timer Independen (item.timerEndMs) — tidak pernah menimpa daftar alarm!
      let timerText = "";
      if (typeof item.timerEndMs === "number" && item.timerEndMs > 0) {
        const remSec = Math.ceil((item.timerEndMs - Date.now()) / 1000);
        if (remSec <= 0) {
          const doneLabel = item.timerLabel || "Timer";
          item.timerEndMs = null;
          item.timerLabel = null;
          saveBoardData();
          startClockRinging(`Timer ${doneLabel} selesai!`, {
            icon: "⏱",
            title: "Timer Selesai",
            time: hmStr,
            clockId: item.id,
          });
        } else {
          const tm = String(Math.floor(remSec / 60)).padStart(2, "0");
          const ts = String(remSec % 60).padStart(2, "0");
          timerText = `⏱ ${tm}:${ts} (${item.timerLabel || "Timer"})`;
        }
      }

      // 2. Cek Alarm Bertingkat (semua alarm aktif pada item.alarms)
      const alarms = ensureClockAlarms(item);
      const activeAlarms = alarms.filter((a) => a.enabled && a.time);
      for (const alm of activeAlarms) {
        const fireKey = `${alm.id}:${dayKey}`;
        if (alm.time === hmStr && !clockFiredAlarmKeys.has(fireKey)) {
          clockFiredAlarmKeys.add(fireKey);
          startClockRinging(alm.label || `Alarm ${alm.time}`, {
            icon: "🔔",
            title: "Alarm Flip Clock",
            time: alm.time,
            clockId: item.id,
          });
        }
      }

      const armed = Boolean(timerText || activeAlarms.length > 0);
      const led = card.querySelector(".clock-led");
      if (led) {
        led.classList.toggle("is-armed", armed);
      }

      const caseEl = card.querySelector(".clock-case");
      if (caseEl) {
        if (clockRinging) {
          caseEl.title = "🔔 Pengingat berbunyi! Klik jam untuk mematikan";
        } else {
          const parts = [];
          if (timerText) parts.push(timerText);
          if (activeAlarms.length === 1) {
            parts.push(`🔔 ${activeAlarms[0].time} ${activeAlarms[0].label || ""}`.trim());
          } else if (activeAlarms.length > 1) {
            parts.push(`🔔 ${activeAlarms.length} alarm aktif (${activeAlarms.map((a) => a.time).join(", ")})`);
          }
          caseEl.title = parts.length
            ? `${parts.join(" • ")} • Klik untuk atur`
            : "Drag sepanjang rak kayu • Klik untuk atur Alarm & Timer";
        }
      }
    });

    clockLastHh = hh;
    clockLastMm = mm;
  }

  function createClockElement(item) {
    if (!item.shelfId || !board.items.some((it) => it.id === item.shelfId && it.type === "shelf")) {
      const firstShelf = board.items.find((it) => it.type === "shelf");
      if (firstShelf) {
        item.shelfId = firstShelf.id;
        if (typeof item.shelfOffset !== "number") item.shelfOffset = 0.72;
      }
    }
    const card = document.createElement("article");
    card.className = `card card--clock${clockRinging ? " is-ringing" : ""}`;
    card.dataset.id = item.id;

    const inner = document.createElement("div");
    inner.className = "card-inner clock-case";
    inner.title = "Drag sepanjang rak kayu • Klik untuk atur Reminder / Timer";

    const actions = document.createElement("div");
    actions.className = "player-actions";

    const alarmBtn = document.createElement("button");
    alarmBtn.type = "button";
    alarmBtn.className = "card-action-btn";
    alarmBtn.title = "Atur Reminder & Timer";
    alarmBtn.textContent = "🔔";
    alarmBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    alarmBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (clockRinging) {
        stopClockRinging();
      } else {
        openClockModalFromUI(item.id);
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "card-action-btn card-action-btn--delete";
    delBtn.title = "Hapus Flip Clock";
    delBtn.textContent = "×";
    delBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      stopClockRinging();
      deleteItem(item.id);
    });

    actions.appendChild(alarmBtn);
    actions.appendChild(delBtn);

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");

    const bezel = document.createElement("div");
    bezel.className = "clock-bezel";
    bezel.innerHTML = `
      <span class="clock-led" aria-hidden="true"></span>
      <div class="clock-tiles">
        <div class="flip-tile flip-tile--hh" data-val="${hh}">
          <div class="flip-top"><span>${hh}</span></div>
          <div class="flip-bottom"><span>${hh}</span></div>
          <span class="flip-hinge flip-hinge--l" aria-hidden="true"></span>
          <span class="flip-hinge flip-hinge--r" aria-hidden="true"></span>
        </div>
        <div class="flip-tile flip-tile--mm" data-val="${mm}">
          <div class="flip-top"><span>${mm}</span></div>
          <div class="flip-bottom"><span>${mm}</span></div>
          <span class="flip-hinge flip-hinge--l" aria-hidden="true"></span>
          <span class="flip-hinge flip-hinge--r" aria-hidden="true"></span>
        </div>
      </div>
    `;

    inner.appendChild(actions);
    inner.appendChild(bezel);
    card.appendChild(inner);

    positionShelfMountedItem(card, item);
    attachShelfGadgetDrag(card, item, () => {
      if (clockRinging) {
        stopClockRinging();
      } else {
        openClockModalFromUI(item.id);
      }
    });
    requestAnimationFrame(tickFlipClocks);
    return card;
  }

  /* =========================================================
     5. MINI RETRO MAILBOX (KOTAK SARAN + GOOGLE SHEETS 2-ARAH + LEADERBOARD)
     ========================================================= */
  const MAILBOX_SEEN_RELEASED_KEY = "pegboard-seen-released-v1";
  let mailboxSelectedCategory = "Saran Fitur";
  let mailboxHasNewRelease = false;
  let mailboxFlagUp = false;
  let mailboxHasEmbeddedEndpoint = false;

  async function refreshMailboxEmbeddedFlag() {
    if (!hasTauri()) return false;
    try {
      mailboxHasEmbeddedEndpoint = Boolean(
        await window.__TAURI__.core.invoke("feedback_has_embedded_endpoint")
      );
    } catch (_) {
      mailboxHasEmbeddedEndpoint = false;
    }
    if (mailboxEndpointBarEl) {
      mailboxEndpointBarEl.classList.toggle("hidden", mailboxHasEmbeddedEndpoint);
    }
    return mailboxHasEmbeddedEndpoint;
  }

  function loadSeenReleasedIds() {
    try {
      const raw = localStorage.getItem(MAILBOX_SEEN_RELEASED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveSeenReleasedIds(setObj) {
    try {
      localStorage.setItem(MAILBOX_SEEN_RELEASED_KEY, JSON.stringify(Array.from(setObj)));
    } catch (_) {}
  }

  function triggerMailboxSentFx() {
    if (btnCornerFeedback) {
      btnCornerFeedback.classList.remove("is-sent-pulse");
      void btnCornerFeedback.offsetWidth;
      btnCornerFeedback.classList.add("is-sent-pulse");
      setTimeout(() => btnCornerFeedback.classList.remove("is-sent-pulse"), 850);
    }
    playFlipClockChime();
  }

  function setFeedbackReleaseBadge(show) {
    mailboxHasNewRelease = Boolean(show);
    if (feedbackReleaseDotEl) {
      feedbackReleaseDotEl.classList.toggle("hidden", !mailboxHasNewRelease);
    }
  }

  function openMailboxModalFromUI() {
    if (hasTauri() && !IS_OVERLAY) {
      window.__TAURI__.core
        .invoke("open_overlay", { action: { kind: "mailbox" } })
        .catch(() => {});
    } else {
      openMailboxModal();
    }
  }

  function syncMailboxEndpointUI() {
    const ep = (board && board.settings && board.settings.feedbackEndpoint) || "";
    const author = (board && board.settings && board.settings.feedbackAuthor) || "";
    if (mailboxEndpointInputEl) mailboxEndpointInputEl.value = ep;
    if (mailboxAuthorInputEl && author) mailboxAuthorInputEl.value = author;
    if (mailboxEndpointBarEl) {
      mailboxEndpointBarEl.classList.toggle("hidden", mailboxHasEmbeddedEndpoint);
    }
    if (mailboxEpBadgeEl) {
      mailboxEpBadgeEl.textContent = mailboxHasEmbeddedEndpoint || ep ? "Terhubung ✓" : "Belum diatur";
    }
  }

  function switchMailboxTab(tabKey) {
    const key = tabKey === "status" ? "status" : tabKey === "rank" ? "rank" : "send";
    if (mailboxSendFormEl) mailboxSendFormEl.classList.toggle("hidden", key !== "send");
    if (mailboxPaneStatusEl) mailboxPaneStatusEl.classList.toggle("hidden", key !== "status");
    if (mailboxPaneRankEl) mailboxPaneRankEl.classList.toggle("hidden", key !== "rank");
    mailboxTabBtns.forEach((btn) => {
      const match = btn.dataset.mbTab === key;
      btn.classList.toggle("active", match);
      btn.setAttribute("aria-selected", String(match));
    });
    if (key === "status" || key === "rank") {
      refreshMailboxBoard(false);
    }
  }

  async function openMailboxModal() {
    await refreshMailboxEmbeddedFlag();
    syncMailboxEndpointUI();
    switchMailboxTab("send");
    if (mailboxBackdropEl) mailboxBackdropEl.classList.remove("hidden");
    if (mailboxMessageInputEl) mailboxMessageInputEl.focus();
  }

  function closeMailboxModal() {
    if (mailboxBackdropEl) mailboxBackdropEl.classList.add("hidden");
    maybeAutoReturnToWallpaper();
  }

  function renderMailboxBoardDOM(data) {
    const myItems = Array.isArray(data && data.myItems) ? data.myItems : [];
    const leaderboard = Array.isArray(data && data.leaderboard) ? data.leaderboard : [];

    if (mailboxStatusListEl) {
      mailboxStatusListEl.innerHTML = "";
      if (!myItems.length) {
        mailboxStatusListEl.innerHTML = '<div class="mailbox-empty">Belum ada masukan atas nama kamu di Google Sheets.</div>';
      } else {
        for (const it of myItems) {
          const stLow = String(it.status || "Masuk").toLowerCase();
          const stCls = stLow.includes("rilis") || stLow.includes("selesai") || stLow.includes("done")
            ? "is-released"
            : stLow.includes("proses") || stLow.includes("kerja")
            ? "is-progress"
            : "";
          const row = document.createElement("div");
          row.className = "mailbox-status-item";
          row.innerHTML = `
            <div class="mailbox-status-top">
              <span class="mailbox-cat-tag">${escapeHtml(it.category || "Saran")} • ${escapeHtml(it.createdAt || "")}</span>
              <span class="mailbox-status-pill ${stCls}">${escapeHtml(it.status || "Masuk")}</span>
            </div>
            <div class="mailbox-status-msg">${escapeHtml(it.message || "")}</div>
            ${it.teamNote ? `<div class="mailbox-team-note">💬 Tim: ${escapeHtml(it.teamNote)}</div>` : ""}
          `;
          mailboxStatusListEl.appendChild(row);
        }
      }
    }

    if (mailboxRankListEl) {
      mailboxRankListEl.innerHTML = "";
      if (!leaderboard.length) {
        mailboxRankListEl.innerHTML = '<div class="mailbox-empty">Belum ada kontributor di Google Sheets.</div>';
      } else {
        const medals = ["🥇", "🥈", "🥉"];
        leaderboard.forEach((r, idx) => {
          const row = document.createElement("div");
          row.className = "mailbox-rank-row";
          row.innerHTML = `
            <span class="mailbox-rank-medal">${medals[idx] || `#${idx + 1}`}</span>
            <span class="mailbox-rank-name">${escapeHtml(r.author || "Anonim")}</span>
            <span class="mailbox-rank-stats">${r.count || 0} saran${r.releasedCount ? ` • 🎉 ${r.releasedCount} rilis` : ""}</span>
          `;
          mailboxRankListEl.appendChild(row);
        });
      }
    }
  }

  async function refreshMailboxBoard(silent = false) {
    if (!hasTauri() || !board) return;
    await refreshMailboxEmbeddedFlag();
    const ep = mailboxHasEmbeddedEndpoint
      ? ""
      : (board.settings && board.settings.feedbackEndpoint) || "";
    const author = (mailboxAuthorInputEl && mailboxAuthorInputEl.value.trim())
      || (board.settings && board.settings.feedbackAuthor)
      || "";
    if (!mailboxHasEmbeddedEndpoint && !ep) {
      if (!silent) {
        if (mailboxStatusListEl) mailboxStatusListEl.innerHTML = '<div class="mailbox-empty">Isi & simpan URL Google Apps Script dulu di tab ✉️ Kirim.</div>';
        if (mailboxRankListEl) mailboxRankListEl.innerHTML = '<div class="mailbox-empty">Isi & simpan URL Google Apps Script dulu di tab ✉️ Kirim.</div>';
      }
      return;
    }
    if (!silent) {
      if (mailboxStatusListEl) mailboxStatusListEl.innerHTML = '<div class="mailbox-empty">Memuat dari Google Sheets...</div>';
      if (mailboxRankListEl) mailboxRankListEl.innerHTML = '<div class="mailbox-empty">Memuat leaderboard tim...</div>';
    }
    try {
      const data = await window.__TAURI__.core.invoke("fetch_feedback_board", {
        endpoint: ep,
        author,
      });
      renderMailboxBoardDOM(data);

      // Deteksi ide yang baru berubah status menjadi "Rilis!" -> tampilkan notifikasi perayaan!
      if (data && Array.isArray(data.myItems)) {
        const seen = loadSeenReleasedIds();
        const newlyReleased = [];
        for (const it of data.myItems) {
          const stLow = String(it.status || "").toLowerCase();
          if ((stLow.includes("rilis") || stLow.includes("done")) && it.id && !seen.has(it.id)) {
            seen.add(it.id);
            newlyReleased.push(it);
          }
        }
        if (newlyReleased.length) {
          saveSeenReleasedIds(seen);
          setFeedbackReleaseBadge(true);
          if (!IS_OVERLAY) {
            const first = newlyReleased[0];
            showFloatingAlertPopup({
              icon: "🎉",
              title: "Ide Kamu Terwujud!",
              desc: `Rilis: ${first.message || "Masukan kamu sudah diterapkan!"}`,
              allowSnooze: false,
            });
          }
        }
      }
    } catch (err) {
      if (!silent) {
        const msg = `<div class="mailbox-empty">Gagal memuat: ${escapeHtml(String(err || ""))}</div>`;
        if (mailboxStatusListEl) mailboxStatusListEl.innerHTML = msg;
        if (mailboxRankListEl) mailboxRankListEl.innerHTML = msg;
      }
    }
  }

  async function handleMailboxSubmit(e) {
    e.preventDefault();
    if (!hasTauri() || !board) return;
    if (!board.settings) board.settings = {};
    const ep = mailboxHasEmbeddedEndpoint
      ? ""
      : (mailboxEndpointInputEl && mailboxEndpointInputEl.value.trim()) || board.settings.feedbackEndpoint || "";
    const author = (mailboxAuthorInputEl && mailboxAuthorInputEl.value.trim()) || "Anonim";
    const message = (mailboxMessageInputEl && mailboxMessageInputEl.value.trim()) || "";
    if (!mailboxHasEmbeddedEndpoint && !ep) {
      showToast("Masukkan URL Google Apps Script tim terlebih dahulu");
      if (mailboxEndpointInputEl) mailboxEndpointInputEl.focus();
      return;
    }
    if (!message) return;

    if (!mailboxHasEmbeddedEndpoint) {
      board.settings.feedbackEndpoint = ep;
    }
    board.settings.feedbackAuthor = author;
    saveBoardData();
    syncMailboxEndpointUI();

    if (mailboxSubmitBtn) {
      mailboxSubmitBtn.disabled = true;
      mailboxSubmitBtn.textContent = "⏳ Mengirim...";
    }
    try {
      await window.__TAURI__.core.invoke("submit_feedback", {
        payload: {
          endpoint: ep,
          id: generateId("fb"),
          author,
          category: mailboxSelectedCategory,
          message,
          theme: board.settings.theme || "retro",
        },
      });
      if (mailboxMessageInputEl) mailboxMessageInputEl.value = "";
      if (mailboxSendHintEl) mailboxSendHintEl.textContent = "✅ Terkirim! Terima kasih atas masukannya.";
      showToast("📮 Masukan terkirim ke Google Sheets tim!");
      closeMailboxModal();
    } catch (err) {
      if (mailboxSendHintEl) mailboxSendHintEl.textContent = `❌ ${err}`;
      showToast(`Gagal mengirim: ${err}`);
    } finally {
      if (mailboxSubmitBtn) {
        mailboxSubmitBtn.disabled = false;
        mailboxSubmitBtn.textContent = "📮 Kirim Masukan";
      }
    }
  }

  function renderBoard(animatePhysics = false) {
    if (IS_OVERLAY) return;
    ensureAllNormalizedBoxes();
    // Simpan posisi scroll setiap whiteboard & kalender agar tidak kembali ke atas saat render ulang
    const savedScrolls = new Map();
    sceneLayerEl.querySelectorAll(".card--whiteboard").forEach((wbEl) => {
      const listEl = wbEl.querySelector(".wb-list");
      if (listEl) savedScrolls.set(wbEl.dataset.id, listEl.scrollTop);
    });
    sceneLayerEl.querySelectorAll(".card--calendar").forEach((calEl) => {
      const agendaEl = calEl.querySelector(".cal-agenda");
      if (agendaEl) savedScrolls.set(calEl.dataset.id, agendaEl.scrollTop);
    });

    sceneLayerEl.innerHTML = "";

    // 1. Whiteboards (z-index: 10), Shelves (z-index: 14), Trash Bin (z-index: 16)
    for (const item of board.items) {
      if (item.type === "whiteboard") {
        const wbEl = createWhiteboardElement(item);
        sceneLayerEl.appendChild(wbEl);
        if (savedScrolls.has(item.id)) {
          const listEl = wbEl.querySelector(".wb-list");
          if (listEl) listEl.scrollTop = savedScrolls.get(item.id);
        }
      } else if (item.type === "calendar") {
        const calEl = createCalendarElement(item);
        sceneLayerEl.appendChild(calEl);
        if (savedScrolls.has(item.id)) {
          const agendaEl = calEl.querySelector(".cal-agenda");
          if (agendaEl) agendaEl.scrollTop = savedScrolls.get(item.id);
        }
      } else if (item.type === "player") {
        sceneLayerEl.appendChild(createPlayerElement(item));
      } else if (item.type === "dock") {
        sceneLayerEl.appendChild(createDockElement(item));
      }
    }
    for (const item of board.items) {
      if (item.type === "shelf") {
        sceneLayerEl.appendChild(createShelfElement(item));
      }
    }
    for (const item of board.items) {
      if (item.type === "vault") {
        sceneLayerEl.appendChild(createVaultElement(item));
      } else if (item.type === "clock") {
        sceneLayerEl.appendChild(createClockElement(item));
      }
    }
    syncCornerTrashBadge();
    for (const item of board.items) {
      if (item.type === "decor") {
        sceneLayerEl.appendChild(createDecorElement(item));
      }
    }
    for (const item of board.items) {
      if (item.type === "journal") {
        sceneLayerEl.appendChild(createJournalElement(item));
      }
    }
    for (const item of board.items) {
      if (item.type === "shelf") {
        layoutJournalsOnShelf(item.id);
      }
    }

    // 2. Per-string SVGs & Pins (z-index dikontrol seragam per tali)
    for (const s of board.strings) {
      ensureRopeState(s);

      const svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("class", "string-svg");
      svg.dataset.stringId = s.id;
      svg.setAttribute("aria-hidden", "true");

      for (const cls of ["twine-shadow", "twine-core", "twine-twist-dark", "twine-twist-light"]) {
        const path = document.createElementNS(SVG_NS, "path");
        path.setAttribute("class", cls);
        svg.appendChild(path);
      }
      sceneLayerEl.appendChild(svg);

      for (const endKey of ["start", "end"]) {
        const pinEl = document.createElement("div");
        pinEl.className = "string-pin";
        pinEl.dataset.stringId = s.id;
        pinEl.dataset.end = endKey;
        pinEl.title = "Drag pin untuk atur panjang & sudut tali rami";

        const pos = getStringEndPx(s, endKey);
        pinEl.style.left = `${pos.x}px`;
        pinEl.style.top = `${pos.y}px`;

        if (endKey === "end") {
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "string-delete-btn";
          delBtn.title = "Hapus tali rami";
          delBtn.textContent = "×";
          delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            deleteStringLine(s.id);
          });
          pinEl.appendChild(delBtn);
        }

        attachPinDragHandler(pinEl, s, endKey);
        sceneLayerEl.appendChild(pinEl);
      }
    }

    // 3. Notes & Polaroid Frames (z-index seragam mengikuti talinya!)
    for (const item of board.items) {
      if (item.type === "note") {
        sceneLayerEl.appendChild(createNoteElement(item));
      } else if (item.type === "polaroid") {
        sceneLayerEl.appendChild(createPolaroidElement(item));
      }
    }

    // 4. Overlay SVG indikator titik jepitan saat drag note
    const previewSvg = document.createElementNS(SVG_NS, "svg");
    previewSvg.setAttribute("class", "clip-preview-svg");
    previewSvg.setAttribute("aria-hidden", "true");
    const clipDot = document.createElementNS(SVG_NS, "circle");
    clipDot.setAttribute("id", "twine-clip-preview");
    clipDot.setAttribute("class", "twine-clip-preview");
    clipDot.setAttribute("r", "7");
    previewSvg.appendChild(clipDot);
    sceneLayerEl.appendChild(previewSvg);

    applyUnifiedZIndices();

    // Deteksi note yang teksnya melebihi tinggi kartu agar diberi fade lembut & indikator '⋯'
    sceneLayerEl.querySelectorAll(".card--note").forEach((noteEl) => {
      const textEl = noteEl.querySelector(".note-text");
      if (!textEl) return;
      const overflowing = textEl.scrollHeight > textEl.clientHeight + 2;
      textEl.classList.toggle("is-overflowing", overflowing);
      if (overflowing) {
        let metaEl = noteEl.querySelector(".note-meta");
        if (!metaEl) {
          metaEl = document.createElement("div");
          metaEl.className = "note-meta";
          const innerEl = noteEl.querySelector(".card-inner");
          if (innerEl) innerEl.appendChild(metaEl);
        }
        if (metaEl && !metaEl.querySelector(".note-meta-more")) {
          const more = document.createElement("span");
          more.className = "note-meta-more";
          more.textContent = "⋯";
          more.title = "Double-click untuk membaca selengkapnya";
          metaEl.prepend(more);
        }
      }
    });

    if (animatePhysics) {
      wakePhysics(80);
    } else {
      settlePhysicsImmediately();
    }
    syncInteractiveRects();
    // Pertahankan status virtual hover setelah re-render agar tombol (− / + / ×) bisa diklik berulang tanpa menghilang!
    if (document.body.classList.contains("wallpaper-mode") && lastHoverPos) {
      lastHoveredCard = null;
      lastHoveredTask = null;
      lastHoveredCalNote = null;
      lastHoveredPin = null;
      updateWallpaperHover(lastHoverPos.x, lastHoverPos.y);
    }
  }

  /* =========================================================
     STRING CRUD
     ========================================================= */
  function addNewStringLine() {
    const { cols, rows } = board.grid;
    const baseRow = Math.min(rows - 2, Math.max(2, 2 + (board.strings.length * 4) % Math.max(4, rows - 4)));
    let startCol = Math.min(cols - 4, Math.max(1, Math.round(cols * 0.35)));
    let endCol = Math.min(cols - 2, Math.max(startCol + 2, Math.round(cols * 0.85)));

    let found = null;
    for (let rOffset = 0; rOffset < rows; rOffset++) {
      const r = (baseRow + rOffset) % rows;
      if (canPlacePin(startCol, r, null, null) && canPlacePin(endCol, r, null, null)) {
        found = { start: { col: startCol, row: r }, end: { col: endCol, row: r } };
        break;
      }
    }

    if (!found) {
      // Cari sepasang lubang bebas mana saja
      const freePins = [];
      for (let r = 1; r < rows && freePins.length < 2; r++) {
        for (let c = 1; c < cols && freePins.length < 2; c++) {
          if (canPlacePin(c, r, null, null)) freePins.push({ col: c, row: r });
        }
      }
      if (freePins.length < 2) {
        showToast("Tidak ada 2 lubang pin bebas tersisa");
        return;
      }
      found = { start: freePins[0], end: freePins[1] };
    }

    board.strings.push({
      id: generateId("s"),
      start: found.start,
      end: found.end,
    });
    renderBoard(true);
    saveBoardData();
    showToast("Tali rami ditambahkan — drag pin ujungnya untuk atur panjang & posisi");
  }

  function deleteStringLine(stringId) {
    const attached = board.items.filter((it) => it.type === "note" && it.stringId === stringId);
    if (attached.length > 0 && board.strings.length <= 1) {
      showToast("Hapus atau pindahkan note terlebih dahulu sebelum menghapus tali terakhir");
      return;
    }

    board.strings = board.strings.filter((s) => s.id !== stringId);
    ropeStates.delete(stringId);

    if (attached.length > 0 && board.strings.length > 0) {
      const targetId = board.strings[board.strings.length - 1].id;
      attached.forEach((n, i) => {
        n.stringId = targetId;
        n.t = Math.min(0.88, Math.max(0.12, (i + 1) / (attached.length + 1)));
      });
      showToast("Note dipindahkan ke tali rami lain");
    }

    renderBoard(true);
    saveBoardData();
  }

  /* =========================================================
     SETTINGS PANEL (Grid + Margin + Whiteboard Size + Note Size)
     ========================================================= */
  function syncSettingsUI() {
    const { cols, rows } = board.grid;
    const { noteSize, wbWidth, wbHeight, boardMargin } = board.settings;
    const activeTheme = THEME_LABELS[board.settings.theme] ? board.settings.theme : "retro";

    if (themeNameValueEl) themeNameValueEl.textContent = THEME_LABELS[activeTheme];
    themeCardBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeId === activeTheme);
    });
    applyNotchThemeModeUI();

    gridSummaryEl.textContent = `${cols} × ${rows} (${cols * rows} slot)`;
    inputColsEl.value = String(cols);
    inputRowsEl.value = String(rows);
    gridPresetBtns.forEach((btn) => {
      const match = Number(btn.dataset.cols) === cols && Number(btn.dataset.rows) === rows;
      btn.classList.toggle("active", match);
    });

    inputBoardMarginEl.value = String(boardMargin);
    boardMarginValueEl.textContent = `${boardMargin} px`;
    boardMarginPresetBtns.forEach((btn) => {
      const match = Number(btn.dataset.margin) === boardMargin;
      btn.classList.toggle("active", match);
    });

    wbSizeSummaryEl.textContent = `${wbWidth} × ${wbHeight} sel`;
    inputWbWEl.max = String(Math.min(18, cols));
    inputWbHEl.max = String(Math.min(18, rows));
    inputWbWEl.value = String(wbWidth);
    inputWbHEl.value = String(wbHeight);
    wbSizePresetBtns.forEach((btn) => {
      const match = Number(btn.dataset.w) === wbWidth && Number(btn.dataset.h) === wbHeight;
      btn.classList.toggle("active", match);
    });

    inputNoteSizeEl.value = String(noteSize);
    noteSizeValueEl.textContent = `${noteSize.toFixed(1)} sel`;
    noteSizePresetBtns.forEach((btn) => {
      const match = Math.abs(Number(btn.dataset.size) - noteSize) < 0.01;
      btn.classList.toggle("active", match);
    });

    const isRandomH = board.settings.journalRandomHeight !== false;
    const jMinH = board.settings.journalMinHeight ?? 46;
    const jMaxH = board.settings.journalMaxHeight ?? 88;
    const jUniH = board.settings.journalUniformHeight ?? 68;

    if (inputJournalRandomEl) {
      inputJournalRandomEl.checked = isRandomH;
      journalRandomControlsEl.classList.toggle("hidden", !isRandomH);
      journalUniformControlsEl.classList.toggle("hidden", isRandomH);

      inputJournalMinHEl.value = String(jMinH);
      journalMinHValueEl.textContent = `${jMinH} px`;
      inputJournalMaxHEl.value = String(jMaxH);
      journalMaxHValueEl.textContent = `${jMaxH} px`;

      inputJournalUniformHEl.value = String(jUniH);
      journalUniformHValueEl.textContent = `${jUniH} px`;
      journalUniformPresetBtns.forEach((btn) => {
        btn.classList.toggle("active", Number(btn.dataset.jh) === jUniH);
      });
    }
  }

  let updateCheckBusy = false;
  let updateInstallBusy = false;

  function setUpdateBadge(hasUpdate) {
    if (settingsUpdateDotEl) {
      settingsUpdateDotEl.classList.toggle("hidden", !hasUpdate);
    }
  }

  async function checkAppUpdate(silent = false) {
    if (!hasTauri() || updateCheckBusy || updateInstallBusy) return;
    updateCheckBusy = true;
    if (!silent) {
      if (btnCheckUpdate) btnCheckUpdate.disabled = true;
      if (updateStatusPillEl) {
        updateStatusPillEl.textContent = "Mengecek...";
        updateStatusPillEl.className = "update-status-pill";
      }
      if (updateStatusDescEl) updateStatusDescEl.textContent = "Menghubungi GitHub Releases untuk memeriksa versi terbaru...";
    }
    try {
      const info = await window.__TAURI__.core.invoke("check_app_update");
      if (updateCurVerEl && info && info.currentVersion) {
        updateCurVerEl.textContent = `v${info.currentVersion}`;
      }
      if (info && info.available) {
        setUpdateBadge(true);
        if (updateStatusPillEl) {
          updateStatusPillEl.textContent = `Tersedia v${info.version}`;
          updateStatusPillEl.className = "update-status-pill is-available";
        }
        if (updateStatusDescEl) {
          updateStatusDescEl.textContent = `Versi baru v${info.version} siap dipasang. Klik "Update Sekarang" untuk mengunduh & restart otomatis.`;
        }
        if (updateNotesBoxEl && updateNewVerEl && updateNotesBodyEl) {
          updateNewVerEl.textContent = `v${info.version}`;
          updateNotesBodyEl.textContent = (info.body && info.body.trim()) || "Perbaikan performa dan pembaruan fitur Pegboard Desktop.";
          updateNotesBoxEl.classList.remove("hidden");
        }
        if (btnInstallUpdate) btnInstallUpdate.classList.remove("hidden");
      } else {
        setUpdateBadge(false);
        if (updateStatusPillEl) {
          updateStatusPillEl.textContent = "Sudah Terbaru";
          updateStatusPillEl.className = "update-status-pill is-latest";
        }
        if (updateStatusDescEl) {
          updateStatusDescEl.textContent = "Pegboard Desktop kamu sudah berada di versi terbaru.";
        }
        if (updateNotesBoxEl) updateNotesBoxEl.classList.add("hidden");
        if (btnInstallUpdate) btnInstallUpdate.classList.add("hidden");
      }
    } catch (err) {
      if (!silent) {
        if (updateStatusPillEl) {
          updateStatusPillEl.textContent = "Gagal Cek";
          updateStatusPillEl.className = "update-status-pill is-error";
        }
        if (updateStatusDescEl) {
          updateStatusDescEl.textContent = String(err || "Tidak dapat menghubungi server pembaruan. Pastikan koneksi internet & URL repo GitHub Releases sudah terisi.");
        }
      }
    } finally {
      updateCheckBusy = false;
      if (btnCheckUpdate) btnCheckUpdate.disabled = false;
    }
  }

  async function installAppUpdate() {
    if (!hasTauri() || updateInstallBusy) return;
    updateInstallBusy = true;
    if (btnInstallUpdate) {
      btnInstallUpdate.disabled = true;
      btnInstallUpdate.textContent = "⏳ Mengunduh...";
    }
    if (btnCheckUpdate) btnCheckUpdate.disabled = true;
    if (updateProgressWrapEl) updateProgressWrapEl.classList.remove("hidden");
    if (updateProgressLabelEl) updateProgressLabelEl.textContent = "Mengunduh pembaruan...";
    if (updateProgressPctEl) updateProgressPctEl.textContent = "0%";
    if (updateProgressFillEl) updateProgressFillEl.style.width = "0%";
    try {
      await window.__TAURI__.core.invoke("install_app_update");
    } catch (err) {
      updateInstallBusy = false;
      if (btnInstallUpdate) {
        btnInstallUpdate.disabled = false;
        btnInstallUpdate.textContent = "⬇️ Update Sekarang";
      }
      if (btnCheckUpdate) btnCheckUpdate.disabled = false;
      if (updateStatusPillEl) {
        updateStatusPillEl.textContent = "Gagal Update";
        updateStatusPillEl.className = "update-status-pill is-error";
      }
      if (updateStatusDescEl) {
        updateStatusDescEl.textContent = String(err || "Gagal memasang pembaruan.");
      }
    }
  }

  async function syncAutostartUI() {
    if (!inputAutostartEl || !hasTauri()) return;
    try {
      const enabled = await window.__TAURI__.core.invoke("get_autostart_enabled");
      inputAutostartEl.checked = Boolean(enabled);
    } catch (_) {}
  }

  async function syncAppVersionUI() {
    if (!updateCurVerEl || !hasTauri()) return;
    try {
      const ver = await window.__TAURI__.core.invoke("get_app_version");
      if (ver) updateCurVerEl.textContent = `v${ver}`;
    } catch (_) {}
  }

  function switchSettingsTab(tabKey) {
    const validTabs = ["theme", "size", "notch", "update"];
    const activeKey = validTabs.includes(tabKey) ? tabKey : "theme";
    if (settingsTabSizeEl) settingsTabSizeEl.classList.toggle("hidden", activeKey !== "size");
    if (settingsTabThemeEl) settingsTabThemeEl.classList.toggle("hidden", activeKey !== "theme");
    if (settingsTabNotchEl) settingsTabNotchEl.classList.toggle("hidden", activeKey !== "notch");
    if (settingsTabUpdateEl) settingsTabUpdateEl.classList.toggle("hidden", activeKey !== "update");
    if (activeKey === "notch") {
      syncAlertStyleUI();
      applyNotchThemeModeUI();
    } else if (activeKey === "update") {
      syncAutostartUI();
      syncAppVersionUI();
    }
    settingsTabBtns.forEach((btn) => {
      const isMatch = btn.dataset.settingsTab === activeKey;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-selected", String(isMatch));
    });
  }

  function openQuickGuideModal() {
    if (!guideBackdropEl) return;
    if (!settingsPanelEl.classList.contains("hidden")) {
      settingsPanelEl.classList.add("hidden");
    }
    guideBackdropEl.classList.remove("hidden");
  }

  function closeQuickGuideModal() {
    if (guideBackdropEl) guideBackdropEl.classList.add("hidden");
    maybeAutoReturnToWallpaper();
  }

  function spawnGuideBookOnShelf() {
    if (!board) return;
    const existing = board.items.find((it) => it.type === "journal" && (it.color === "guide" || it.id === "guide_book"));
    if (existing) {
      showToast("📖 Buku Panduan Cepat sudah ada di rak kayu");
      return;
    }
    const firstShelf = board.items.find((it) => it.type === "shelf");
    if (!firstShelf) {
      showToast("Tambahkan Papan Rak Kayu terlebih dahulu lewat + Alat");
      return;
    }
    board.items.push({
      id: "guide_book",
      type: "journal",
      title: "Panduan Cepat",
      color: "guide",
      shelfId: firstShelf.id,
      shelfOrder: 0,
      slot: { col: firstShelf.slot.col, row: firstShelf.slot.row },
      span: { w: 1, h: 1 },
      pages: [
        {
          id: "gp1",
          title: "1. Selamat Datang & Tata Papan",
          content: "Selamat datang di Retro Pegboard Desktop!\n\n• Geser Widget: Drag dari bagian header widget atau papan rak kayu untuk memindahkan posisi.\n• + Alat (Kanan Bawah): Tambah To-Do List, Kalender, Audio Player, App Dock, Flip Clock, Brankas, Buku Jurnal, Polaroid & Dekorasi.\n• 🗑 Bin (Kanan Bawah): Lihat & pulihkan item yang dihapus.\n• ⚙ Pengaturan: Ganti 6 tema (termasuk Midnight Dark), atur grid, autostart, dan cek pembaruan otomatis.\n\nTips: Setelah hafal, buku panduan ini bebas dihapus — dan selalu bisa dibuka lagi di ⚙ Pengaturan → Sistem & Integrasi!",
          updatedAt: "",
        },
        {
          id: "gp2",
          title: "2. To-Do, Prioritas & Sub-Tugas",
          content: "• Tambah Cepat: Klik kolom '+ Tambah to-do...' di bawah papan To-Do. Klik tombol • untuk pilih Prioritas (▲ Tinggi, = Sedang, ▼ Rendah) dan 🕒 untuk Reminder jam.\n• Pengurutan: Klik tombol '↕ Manual' di header To-Do untuk beralih antara Manual (drag-drop), Prioritas, atau Tenggat.\n• Sub-Tugas (Checklist): Hover tugas → klik ✎ → tambahkan sub-tugas (+ Sub).\n• Accordion Sub-Tugas: Klik baris tugas untuk buka/tutup daftar sub-tugas; klik tepat di kotak centang untuk menandai tugas utama selesai.",
          updatedAt: "",
        },
        {
          id: "gp3",
          title: "3. Living Dynamic Notch (3 Tab)",
          content: "Arahkan kursor ke tepi atas tengah layar saat bekerja di Chrome / VS Code / Office (tanpa perlu minimize!):\n\n• Tab Utama: Kontrol musik live (⏮ ▶ ⏭), tambah To-Do cepat 1 baris, dan lihat agenda berikutnya + tombol 1-klik Join Meet.\n• Tab Tugas: Lihat & centang langsung 5 tugas prioritas teratas.\n• Tab Fokus: Jalankan Timer Pomodoro (5m / 15m / 25m / 45m) & cek alarm aktif.\n• Pintar & Tenang: Notch otomatis sembunyi saat melihat Desktop atau menonton video Fullscreen. Ubah gaya (Garis Tipis / Jam / Stealth Dark) di ⚙ Pengaturan → Notch & Notifikasi.",
          updatedAt: "",
        },
        {
          id: "gp4",
          title: "4. Shortcut, Kalender & Kotak Saran",
          content: "• Ctrl + Alt + V : Buka cepat Mini Password Vault (terenkripsi AES-256-GCM, clipboard auto-clear 30 detik) dari jendela mana saja.\n• Kalender & Catatan: Hubungkan Google Calendar di Pengaturan untuk agenda & alert H-5 menit. Klik '+ Catatan' untuk catatan tanggal + pengingat dengan tanda lingkaran spidol.\n• Kotak Kritik & Saran (✉️): Kirim ide fitur atau laporan bug langsung ke tim — Anda akan mendapat notifikasi 🎉 khusus begitu ide Anda dirilis!",
          updatedAt: "",
        },
      ],
    });
    if (!IS_OVERLAY) renderBoard(false);
    saveBoardData();
    showToast("📖 Buku Panduan Cepat diletakkan di rak kayu!");
  }

  function toggleSettingsPanel(forceOpen) {
    const isHidden = settingsPanelEl.classList.contains("hidden");
    const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : isHidden;
    settingsPanelEl.classList.toggle("hidden", !shouldOpen);
    if (btnSettings) btnSettings.classList.toggle("active", shouldOpen);
    document.body.classList.toggle("show-grid", shouldOpen);
    if (shouldOpen) {
      syncSettingsUI();
      syncAppVersionUI();
      syncAutostartUI();
    }
  }

  function clampAllToGrid() {
    const { cols, rows } = board.grid;
    board.settings.wbWidth = Math.min(board.settings.wbWidth, cols);
    board.settings.wbHeight = Math.min(board.settings.wbHeight, rows);

    for (const s of board.strings) {
      s.start.col = Math.max(0, Math.min(cols - 1, s.start.col));
      s.start.row = Math.max(0, Math.min(rows - 1, s.start.row));
      s.end.col = Math.max(0, Math.min(cols - 1, s.end.col));
      s.end.row = Math.max(0, Math.min(rows - 1, s.end.row));
    }

    for (const item of board.items) {
      if (
        item.type === "whiteboard" ||
        item.type === "calendar" ||
        item.type === "player"
      ) {
        item.span.w = Math.max(4, Math.min(item.span.w, cols));
        item.span.h = Math.max(5, Math.min(item.span.h, rows));
        item.slot.col = Math.max(0, Math.min(cols - item.span.w, item.slot.col));
        item.slot.row = Math.max(0, Math.min(rows - item.span.h, item.slot.row));
      } else if (item.type === "dock") {
        item.span.w = Math.max(1, Math.min(12, Math.round(item.span.w || 4)));
        item.span.h = Math.max(1, Math.min(10, Math.round(item.span.h || 2)));
        const gSpan = getItemGridSpan(item);
        item.slot.col = Math.max(0, Math.min(Math.max(0, cols - gSpan.w), item.slot.col));
        item.slot.row = Math.max(0, Math.min(Math.max(0, rows - gSpan.h), item.slot.row));
      } else if (item.type === "shelf") {
        item.span.w = Math.max(3, Math.min(item.span.w, cols));
        item.slot.col = Math.max(0, Math.min(cols - item.span.w, item.slot.col));
        item.slot.row = Math.max(1, Math.min(rows - 1, item.slot.row));
      }
    }
  }

  function snapAllBoxesToGrid() {
    if (!board) return;
    const cols = Math.max(1, board.grid.cols);
    const rows = Math.max(1, board.grid.rows);

    // 1. Re-snap seluruh pin tali tepat ke pusat lubang pegboard terdekat
    for (const s of board.strings) {
      for (const endKey of ["start", "end"]) {
        const p = getStringEndPx(s, endKey);
        const c = Math.max(0, Math.min(cols - 1, Math.round(p.x / cellSize - 0.5)));
        const r = Math.max(0, Math.min(rows - 1, Math.round(p.y / cellSize - 0.5)));
        s[endKey].col = c;
        s[endKey].row = r;
        s[`${endKey}Norm`] = { x: (c + 0.5) / cols, y: (r + 0.5) / rows };
      }
    }

    // 2. Re-snap seluruh widget dinding agar tepi kiri-atas & dimensi menempel pas di kelipatan lubang pegboard
    for (const item of board.items) {
      if (
        item.type !== "whiteboard" &&
        item.type !== "calendar" &&
        item.type !== "player" &&
        item.type !== "dock" &&
        item.type !== "shelf"
      ) continue;

      const cur = getItemPxRect(item);
      const minCols = item.type === "shelf" ? 4 : item.type === "dock" ? Math.max(2, item.span.w * 2) : 6;
      const minRows = item.type === "shelf"
        ? 1
        : item.type === "dock"
        ? Math.max(2, item.span.h * 2)
        : item.type === "player" && item.playerMode === "bar"
        ? 3
        : 6;

      let wCells = Math.max(minCols, Math.min(cols, Math.round(cur.width / cellSize)));
      let hCells = item.type === "shelf"
        ? 1
        : Math.max(minRows, Math.min(rows, Math.round(cur.height / cellSize)));

      if (item.type === "dock") {
        // Jaga agar tiap keycap selalu pas pada kelipatan sel pegboard
        const kCols = Math.max(1, Math.min(12, Math.round(item.span.w || 4)));
        const kRows = Math.max(1, Math.min(10, Math.round(item.span.h || 2)));
        const perKeyCells = Math.max(2, Math.round(cur.width / (kCols * cellSize)));
        wCells = Math.min(cols, kCols * perKeyCells);
        hCells = Math.min(rows, kRows * perKeyCells);
      }

      const c = Math.max(0, Math.min(cols - wCells, Math.round(cur.left / cellSize)));
      const minRow = item.type === "shelf" ? 1 : 0;
      const r = Math.max(minRow, Math.min(rows - hCells, Math.round(cur.top / cellSize)));

      setItemBoxFromPx(item, c * cellSize, r * cellSize, wCells * cellSize, hCells * cellSize);
      if (item.type !== "dock") {
        item.span.w = wCells;
        item.span.h = hCells;
      }
    }
  }

  const ALLOWED_GRID_COLS = [48, 56, 64, 72];
  function snapAllowedCols(rawCols) {
    const n = Number(rawCols);
    if (Number.isNaN(n)) return 48;
    return ALLOWED_GRID_COLS.reduce((best, c) => (Math.abs(c - n) < Math.abs(best - n) ? c : best), 48);
  }

  function applyGridChange(newCols, newRows) {
    const cols = snapAllowedCols(newCols);
    const rows = Math.max(27, Math.min(48, Math.round(newRows)));
    if (Number.isNaN(rows)) return;
    if (board.grid.cols === cols && board.grid.rows === rows) return;

    // 1. Pastikan koordinat fisik ternormalisasi tersimpan sebelum grid berubah
    ensureAllNormalizedBoxes();

    // 2. Terapkan kerapatan lubang baru, hitung cellSize baru, lalu re-snap ringan ke lubang terdekat
    //    agar setiap pin, audio player, kalender, dan widget lain menempel presisi di titik pegboard
    //    tanpa tepi menjulur yang memblokir slot kosong di sebelahnya.
    board.grid.cols = cols;
    board.grid.rows = rows;
    updateGridMetrics();
    snapAllBoxesToGrid();
    resetAllRopeStates();
    renderBoard(false);
    syncSettingsUI();
    saveBoardData();
  }

  function applyThemeChange(newTheme) {
    if (!THEME_LABELS[newTheme]) return;
    board.settings.theme = newTheme;
    updateGridMetrics();
    syncSettingsUI();
    saveBoardData();
    showToast(`Tema diubah ke ${THEME_LABELS[newTheme]}`);
  }

  function applyBoardMarginChange(newMargin) {
    const margin = Math.max(0, Math.min(100, Math.round(newMargin)));
    if (Number.isNaN(margin)) return;
    board.settings.boardMargin = margin;
    updateGridMetrics();
    resetAllRopeStates();
    renderBoard(false);
    syncSettingsUI();
    saveBoardData();
  }

  function applyWhiteboardSizeChange(newW, newH) {
    const w = Math.max(4, Math.min(Math.min(18, board.grid.cols), Math.round(newW)));
    const h = Math.max(5, Math.min(Math.min(18, board.grid.rows), Math.round(newH)));
    if (Number.isNaN(w) || Number.isNaN(h)) return;

    board.settings.wbWidth = w;
    board.settings.wbHeight = h;
    for (const item of board.items) {
      if (item.type === "whiteboard") {
        item.span.w = w;
        item.span.h = h;
        const origRect = getItemPxRect(item);
        const newW = w * cellSize;
        const newH = h * cellSize;
        const clampedL = Math.max(0, Math.min(Math.max(0, boardW - newW), origRect.left));
        const clampedT = Math.max(0, Math.min(Math.max(0, boardH - newH), origRect.top));
        setItemBoxFromPx(item, clampedL, clampedT, newW, newH);
      }
    }
    renderBoard(false);
    syncSettingsUI();
    saveBoardData();
  }

  function applyNoteSizeChange(newSize) {
    const size = Math.max(1.5, Math.min(6.0, Math.round(newSize * 2) / 2));
    if (Number.isNaN(size)) return;
    board.settings.noteSize = size;
    updateGridMetrics();
    wakePhysics(50);
    syncSettingsUI();
    saveBoardData();
  }

  function applyJournalHeightSettings(patch) {
    if (typeof patch.journalRandomHeight === "boolean") {
      board.settings.journalRandomHeight = patch.journalRandomHeight;
    }
    if (typeof patch.journalMinHeight === "number" && !Number.isNaN(patch.journalMinHeight)) {
      const minVal = Math.max(36, Math.min(120, Math.round(patch.journalMinHeight)));
      board.settings.journalMinHeight = minVal;
      if ((board.settings.journalMaxHeight ?? 88) < minVal) {
        board.settings.journalMaxHeight = minVal;
      }
    }
    if (typeof patch.journalMaxHeight === "number" && !Number.isNaN(patch.journalMaxHeight)) {
      const maxVal = Math.max(40, Math.min(140, Math.round(patch.journalMaxHeight)));
      board.settings.journalMaxHeight = maxVal;
      if ((board.settings.journalMinHeight ?? 46) > maxVal) {
        board.settings.journalMinHeight = maxVal;
      }
    }
    if (typeof patch.journalUniformHeight === "number" && !Number.isNaN(patch.journalUniformHeight)) {
      board.settings.journalUniformHeight = Math.max(36, Math.min(140, Math.round(patch.journalUniformHeight)));
    }

    if (!IS_OVERLAY) {
      for (const item of board.items) {
        if (item.type === "shelf") layoutJournalsOnShelf(item.id);
      }
      syncInteractiveRects();
    }
    syncSettingsUI();
    saveBoardData();
  }

  /* =========================================================
     WHITEBOARD TASK & NOTE CRUD
     ========================================================= */
  function addWhiteboardTask(boardId, text, dueAt = null, priority = null) {
    const wb = board.items.find((it) => it.id === boardId && it.type === "whiteboard");
    if (!wb) return;
    if (!Array.isArray(wb.tasks)) wb.tasks = [];
    const taskObj = { id: generateId("t"), text, done: false };
    if (dueAt) taskObj.dueAt = dueAt;
    const normPrio = normalizePriority(priority);
    if (normPrio) taskObj.priority = normPrio;
    const firstDoneIdx = wb.tasks.findIndex((t) => t.done);
    if (firstDoneIdx === -1) {
      wb.tasks.push(taskObj);
    } else {
      wb.tasks.splice(firstDoneIdx, 0, taskObj);
    }
    renderBoard(false);
    saveBoardData();

    const listEl = sceneLayerEl.querySelector(`.card[data-id="${boardId}"] .wb-list`);
    if (listEl && firstDoneIdx === -1) listEl.scrollTop = listEl.scrollHeight;
    const input = sceneLayerEl.querySelector(`.card[data-id="${boardId}"] .wb-add-input`);
    if (input) input.focus();
  }

  function toggleWhiteboardSubtask(boardId, taskId, subId) {
    const wb = board.items.find((it) => it.id === boardId && it.type === "whiteboard");
    if (!wb || !Array.isArray(wb.tasks)) return;
    const task = wb.tasks.find((t) => t.id === taskId);
    if (!task || !Array.isArray(task.subtasks)) return;
    const sub = task.subtasks.find((s) => s.id === subId);
    if (!sub) return;
    sub.done = !sub.done;

    // Sinkronisasi 2 arah antara sub-tugas dan tugas utama
    const allSubsDone = task.subtasks.length > 0 && task.subtasks.every((s) => s.done);
    if (allSubsDone && !task.done) {
      task.done = true;
      wb.tasks = [...wb.tasks.filter((t) => !t.done), ...wb.tasks.filter((t) => t.done)];
    } else if (!allSubsDone && task.done) {
      task.done = false;
      wb.tasks = [...wb.tasks.filter((t) => !t.done), ...wb.tasks.filter((t) => t.done)];
    }

    const oldList = sceneLayerEl.querySelector(`.card--whiteboard[data-id="${boardId}"] .wb-list`);
    const prevScroll = oldList ? oldList.scrollTop : 0;
    renderBoard(false);
    const newList = sceneLayerEl.querySelector(`.card--whiteboard[data-id="${boardId}"] .wb-list`);
    if (newList) newList.scrollTop = prevScroll;
    saveBoardData();
  }

  function toggleWhiteboardTask(boardId, taskId) {
    const wb = board.items.find((it) => it.id === boardId && it.type === "whiteboard");
    if (!wb || !Array.isArray(wb.tasks)) return;
    const task = wb.tasks.find((t) => t.id === taskId);
    if (!task) return;
    task.done = !task.done;
    // Sinkronisasi: mencentang/batal centang tugas utama ikut menyelaraskan semua sub-tugasnya
    if (Array.isArray(task.subtasks) && task.subtasks.length > 0) {
      for (const s of task.subtasks) {
        s.done = task.done;
      }
    }

    // Otomatis pindahkan tugas selesai ke bagian bawah daftar secara stabil
    wb.tasks = [...wb.tasks.filter((t) => !t.done), ...wb.tasks.filter((t) => t.done)];

    const oldList = sceneLayerEl.querySelector(`.card--whiteboard[data-id="${boardId}"] .wb-list`);
    const prevScroll = oldList ? oldList.scrollTop : 0;
    renderBoard(false);
    const newList = sceneLayerEl.querySelector(`.card--whiteboard[data-id="${boardId}"] .wb-list`);
    if (newList) newList.scrollTop = prevScroll;
    saveBoardData();
  }

  function clearDoneWhiteboardTasks(boardId) {
    const wb = board.items.find((it) => it.id === boardId && it.type === "whiteboard");
    if (!wb || !Array.isArray(wb.tasks)) return;
    const before = wb.tasks.length;
    wb.tasks = wb.tasks.filter((t) => !t.done);
    const removed = before - wb.tasks.length;
    if (removed > 0) {
      renderBoard(false);
      saveBoardData();
      showToast(`${removed} tugas selesai dibersihkan`);
    }
  }

  function syncInlinePrioBtnUI() {
    if (!wbInlinePrioBtn) return;
    const p = normalizePriority(wbInlineAddPriority);
    wbInlinePrioBtn.dataset.prio = p;
    if (p && PRIORITY_META[p]) {
      wbInlinePrioBtn.textContent = PRIORITY_META[p].sym;
      wbInlinePrioBtn.title = `${PRIORITY_META[p].label} (klik untuk ubah)`;
    } else {
      wbInlinePrioBtn.textContent = "•";
      wbInlinePrioBtn.title = "Prioritas: Normal (klik untuk ubah)";
    }
  }

  function openInlineAddTask(boardId, rect = null) {
    if (!wbInlineAddBackdropEl || !wbInlineAddBarEl || !wbInlineAddTextEl) return;
    wbInlineAddBoardId = boardId;
    wbInlineAddPriority = "";
    syncInlinePrioBtnUI();
    wbInlineAddTextEl.value = "";
    if (wbInlineAddDueEl) wbInlineAddDueEl.value = "";
    if (wbInlineDueWrapEl) wbInlineDueWrapEl.classList.add("hidden");
    if (wbInlineDueToggleEl) wbInlineDueToggleEl.classList.remove("is-active");

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const barW = rect && rect.width ? Math.max(220, Math.round(rect.width)) : 320;
    let left = rect && typeof rect.left === "number" ? Math.round(rect.left) : Math.round((vw - barW) / 2);
    let top = rect && typeof rect.top === "number" ? Math.round(rect.top) : Math.round(vh / 2 - 24);
    left = Math.max(8, Math.min(vw - barW - 8, left));
    top = Math.max(8, Math.min(vh - 96, top));

    wbInlineAddBarEl.style.left = `${left}px`;
    wbInlineAddBarEl.style.top = `${top}px`;
    wbInlineAddBarEl.style.width = `${barW}px`;

    wbInlineAddBackdropEl.classList.remove("hidden");
    wbInlineAddTextEl.focus();
  }

  function closeInlineAddTask() {
    if (wbInlineAddBackdropEl) wbInlineAddBackdropEl.classList.add("hidden");
    wbInlineAddBoardId = null;
    maybeAutoReturnToWallpaper();
  }

  function deleteWhiteboardTask(boardId, taskId) {
    const wb = board.items.find((it) => it.id === boardId && it.type === "whiteboard");
    if (!wb || !Array.isArray(wb.tasks)) return;
    wb.tasks = wb.tasks.filter((t) => t.id !== taskId);
    renderBoard(false);
    saveBoardData();
  }

  function cycleNoteColor(id) {
    const item = board.items.find((it) => it.id === id);
    if (!item || item.type !== "note") return;
    const idx = NOTE_COLORS.indexOf(item.color || "mustard");
    item.color = NOTE_COLORS[(idx + 1) % NOTE_COLORS.length];
    renderBoard(false);
    saveBoardData();
  }

  function deleteItem(id) {
    const removed = board.items.find((it) => it.id === id);
    if (!removed) return;

    // Pindahkan Note, Whiteboard, atau Buku Jurnal ke Trash Bin agar bisa di-restore atau dihapus permanen
    if (removed.type === "note" || removed.type === "whiteboard" || removed.type === "journal") {
      if (!Array.isArray(board.trash)) board.trash = [];
      board.trash.unshift({
        id: generateId("tr"),
        deletedAt: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
        item: structuredClone(removed),
      });
      const label =
        removed.type === "note"
          ? "Note"
          : removed.type === "journal"
          ? "Buku Jurnal"
          : "Whiteboard";
      showToast(`${label} dipindahkan ke Trash Bin`);
    }

    board.items = board.items.filter((it) => it.id !== id);
    if (removed.type === "polaroid") {
      showToast("Bingkai Foto Polaroid dihapus");
    }
    renderBoard(removed.type === "note" || removed.type === "polaroid");
    saveBoardData();
  }

  /* =========================================================
     TRASH BIN MODAL (Restore & Full Delete)
     ========================================================= */
  async function openTrashModalFromUI() {
    if (hasTauri() && !IS_OVERLAY) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "trash" },
      }).catch(() => {});
    } else {
      openTrashModal();
    }
  }

  function openTrashModal() {
    renderTrashModal();
    trashBackdropEl.classList.remove("hidden");
  }

  function closeTrashModal() {
    trashBackdropEl.classList.add("hidden");
    maybeAutoReturnToWallpaper();
  }

  function renderTrashModal() {
    const entries = Array.isArray(board.trash) ? board.trash : [];
    trashCountPillEl.textContent = `${entries.length} item`;
    trashEmptyAllBtn.disabled = entries.length === 0;
    trashListEl.innerHTML = "";

    if (entries.length === 0) {
      const empty = document.createElement("div");
      empty.className = "trash-empty";
      empty.textContent = "Trash Bin kosong. Note atau Whiteboard yang dihapus akan muncul di sini.";
      trashListEl.appendChild(empty);
      return;
    }

    for (const entry of entries) {
      const row = document.createElement("div");
      row.className = "trash-entry";

      const info = document.createElement("div");
      info.className = "trash-entry-info";

      const meta = document.createElement("div");
      meta.className = "trash-entry-meta";

      if (entry.item.type === "note") {
        const dot = document.createElement("span");
        dot.className = "trash-color-dot";
        dot.style.background = `var(--note-${entry.item.color || "mustard"})`;
        meta.appendChild(dot);
        meta.appendChild(document.createTextNode(`Sticky Note • ${entry.deletedAt || ""}`));
      } else if (entry.item.type === "journal") {
        const pageCount = Array.isArray(entry.item.pages) ? entry.item.pages.length : 1;
        const lockIcon = entry.item.passwordHash ? " 🔒" : "";
        meta.textContent = `Buku Jurnal (${pageCount} hal.)${lockIcon} • ${entry.deletedAt || ""}`;
      } else {
        const taskCount = Array.isArray(entry.item.tasks) ? entry.item.tasks.length : 0;
        meta.textContent = `Whiteboard (${taskCount} to-do) • ${entry.deletedAt || ""}`;
      }

      const preview = document.createElement("div");
      preview.className = "trash-entry-preview";
      preview.textContent =
        entry.item.type === "note"
          ? htmlToPlainText(entry.item.text) || "(Catatan kosong)"
          : entry.item.title || (entry.item.type === "journal" ? "Jurnal" : "To-Do List");

      info.appendChild(meta);
      info.appendChild(preview);

      const actions = document.createElement("div");
      actions.className = "trash-entry-actions";

      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "btn-restore-sm";
      restoreBtn.textContent = "Restore";
      restoreBtn.addEventListener("click", () => restoreTrashEntry(entry.id));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-danger-sm";
      delBtn.textContent = "Hapus";
      delBtn.addEventListener("click", () => permanentlyDeleteTrashEntry(entry.id));

      actions.appendChild(restoreBtn);
      actions.appendChild(delBtn);

      row.appendChild(info);
      row.appendChild(actions);
      trashListEl.appendChild(row);
    }
  }

  function restoreTrashEntry(entryId) {
    const idx = board.trash.findIndex((tr) => tr.id === entryId);
    if (idx === -1) return;
    const [entry] = board.trash.splice(idx, 1);
    const restored = structuredClone(entry.item);

    if (restored.type === "note") {
      // Jika tidak ada tali rami sama sekali, buat 1 tali otomatis
      if (board.strings.length === 0) {
        addNewStringLine();
      }
      const hasOrigString = board.strings.some((s) => s.id === restored.stringId);
      if (!hasOrigString) {
        const best = pickBestStringAndT();
        restored.stringId = best.stringId;
        restored.t = best.t;
      }
      board.items.push(restored);
      renderBoard(true);
    } else if (restored.type === "whiteboard") {
      const w = Math.min(restored.span.w || board.settings.wbWidth, board.grid.cols);
      const h = Math.min(restored.span.h || board.settings.wbHeight, board.grid.rows);
      restored.span = { w, h };
      if (!canPlaceWhiteboard(null, restored.slot.col, restored.slot.row, w, h)) {
        const free = findFirstFreeWhiteboardSlot(w, h);
        if (!free) {
          board.trash.unshift(entry);
          showToast(`Tidak ada slot kosong ${w}×${h} untuk restore whiteboard`);
          return;
        }
        restored.slot = free;
      }
      board.items.push(restored);
      renderBoard(false);
    } else if (restored.type === "journal") {
      const shelves = board.items.filter((it) => it.type === "shelf");
      const hasOrigShelf = shelves.some((sh) => sh.id === restored.shelfId);
      if (!hasOrigShelf && shelves.length > 0) {
        restored.shelfId = shelves[0].id;
      }
      restored.shelfOrder = getSortedJournalsOnShelf(restored.shelfId).length;
      board.items.push(restored);
      renderBoard(false);
    }

    renderTrashModal();
    saveBoardData();
    showToast("Item berhasil di-restore ke pegboard");
  }

  function permanentlyDeleteTrashEntry(entryId) {
    board.trash = board.trash.filter((tr) => tr.id !== entryId);
    renderTrashModal();
    renderBoard(false);
    saveBoardData();
  }

  function emptyTrash() {
    if (!board.trash || board.trash.length === 0) return;
    board.trash = [];
    renderTrashModal();
    renderBoard(false);
    saveBoardData();
    showToast("Trash Bin dikosongkan permanen");
  }

  // Modal helpers
  function selectSwatch(color) {
    if (modalState) modalState.color = color;
    swatchButtons.forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.color === color);
    });
  }

  function updateNoteToolbarState() {
    if (!noteToolbarEl || noteEditorWrapEl.classList.contains("hidden")) return;
    noteFmtButtons.forEach((btn) => {
      const cmd = btn.dataset.cmd;
      let active = false;
      try {
        active = document.queryCommandState(cmd);
      } catch (_) {}
      btn.classList.toggle("is-active", Boolean(active));
    });
  }

  function openModal({
    title,
    label,
    placeholder,
    value,
    showColors,
    color,
    isNoteEditor = false,
    showDue = false,
    dueAt = "",
    metaText = "",
    state,
  }) {
    modalState = state;
    modalTitleEl.textContent = title;
    itemFormEl.classList.toggle("modal-card--note-editor", Boolean(isNoteEditor));
    noteHeaderColorsEl.classList.toggle("hidden", !showColors);
    if (showColors) selectSwatch(color || "mustard");

    // Toggle antara plain textarea vs rich-text note editor
    itemTextLabelEl.classList.toggle("hidden", Boolean(isNoteEditor));
    itemTextEl.classList.toggle("hidden", Boolean(isNoteEditor));
    noteEditorWrapEl.classList.toggle("hidden", !isNoteEditor);

    // Toggle prioritas & reminder tanggal/waktu khusus to-do task
    if (taskPriorityGroupEl) {
      taskPriorityGroupEl.classList.toggle("hidden", !showDue);
      modalTaskPriority = normalizePriority(state && state.priority);
      function renderModalSubtasksList() {
    if (!taskSubtasksListEl) return;
    taskSubtasksListEl.innerHTML = "";
    for (const st of modalTaskSubtasks) {
      const row = document.createElement("div");
      row.className = `task-subtask-edit-row${st.done ? " is-done" : ""}`;
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = Boolean(st.done);
      chk.addEventListener("change", () => {
        st.done = chk.checked;
        row.classList.toggle("is-done", st.done);
      });
      const txt = document.createElement("span");
      txt.textContent = st.text;
      const del = document.createElement("button");
      del.type = "button";
      del.className = "task-subtask-del-btn";
      del.textContent = "×";
      del.title = "Hapus sub-tugas";
      del.addEventListener("click", () => {
        modalTaskSubtasks = modalTaskSubtasks.filter((x) => x.id !== st.id);
        renderModalSubtasksList();
      });
      row.appendChild(chk);
      row.appendChild(txt);
      row.appendChild(del);
      taskSubtasksListEl.appendChild(row);
    }
  }

  function addModalSubtaskFromInput() {
    if (!taskSubtaskInputEl) return;
    const text = taskSubtaskInputEl.value.trim();
    if (!text) return;
    modalTaskSubtasks.push({ id: generateId("st"), text, done: false });
    taskSubtaskInputEl.value = "";
    renderModalSubtasksList();
    taskSubtaskInputEl.focus();
  }

  if (taskSubtaskAddBtn) {
    taskSubtaskAddBtn.addEventListener("click", addModalSubtaskFromInput);
  }
  if (taskSubtaskInputEl) {
    taskSubtaskInputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addModalSubtaskFromInput();
      }
    });
  }

  taskPriorityChips.forEach((btn) => {
        btn.classList.toggle("active", (btn.dataset.prio || "") === modalTaskPriority);
      });
    }
    taskDueGroupEl.classList.toggle("hidden", !showDue);
    taskDueInputEl.value = showDue && dueAt ? dueAt : "";

    // Sub-tugas editor khusus to-do task
    if (taskSubtasksGroupEl) {
      taskSubtasksGroupEl.classList.toggle("hidden", !showDue);
      modalTaskSubtasks = Array.isArray(state && state.subtasks)
        ? state.subtasks.map((s) => ({ id: s.id || generateId("st"), text: String(s.text || ""), done: Boolean(s.done) }))
        : [];
      if (taskSubtaskInputEl) taskSubtaskInputEl.value = "";
      renderModalSubtasksList();
    }

    // Info created/updated di footer modal
    if (metaText) {
      modalMetaTimestampsEl.textContent = metaText;
      modalMetaTimestampsEl.classList.remove("hidden");
    } else {
      modalMetaTimestampsEl.textContent = "";
      modalMetaTimestampsEl.classList.add("hidden");
    }

    if (isNoteEditor) {
      noteEditorEl.dataset.placeholder = placeholder || "Tulis catatan di sini...";
      noteEditorEl.innerHTML = sanitizeNoteHtml(value || "");
      modalBackdropEl.classList.remove("hidden");
      noteEditorEl.focus();
      // Letakkan kursor di akhir teks
      const range = document.createRange();
      range.selectNodeContents(noteEditorEl);
      range.collapse(false);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      updateNoteToolbarState();
    } else {
      itemTextLabelEl.textContent = label;
      itemTextEl.placeholder = placeholder;
      itemTextEl.value = value || "";
      modalBackdropEl.classList.remove("hidden");
      itemTextEl.focus();
      if (value) itemTextEl.select();
    }
  }

  function openCreateWhiteboardModal() {
    const w = Math.min(board.settings.wbWidth, board.grid.cols);
    const h = Math.min(board.settings.wbHeight, board.grid.rows);
    if (!findFirstFreeWhiteboardSlot(w, h)) {
      showToast(`Tidak ada slot kosong ${w}×${h} (bebas dari pin tali)`);
      return;
    }
    openModal({
      title: `Tambah Whiteboard To-Do (${w}×${h})`,
      label: "Judul Whiteboard",
      placeholder: "Contoh: To-Do Hari Ini, Project X...",
      value: "To-Do List",
      showColors: false,
      state: { mode: "create-whiteboard", w, h },
    });
  }

  function openEditWhiteboardModal(id) {
    const wb = board.items.find((it) => it.id === id);
    if (!wb) return;
    openModal({
      title: "Ubah Judul Whiteboard",
      label: "Judul Whiteboard",
      placeholder: "Judul papan...",
      value: wb.title || "To-Do List",
      showColors: false,
      state: { mode: "edit-whiteboard", id },
    });
  }

  function openEditTaskModal(boardId, taskId) {
    const wb = board.items.find((it) => it.id === boardId);
    const task = wb && wb.tasks ? wb.tasks.find((t) => t.id === taskId) : null;
    if (!task) return;
    openModal({
      title: "Edit Tugas",
      label: "Teks Tugas",
      placeholder: "Tulis tugas...",
      value: task.text,
      showColors: false,
      showDue: true,
      dueAt: task.dueAt || "",
      state: { mode: "edit-task", boardId, taskId, priority: task.priority || "", subtasks: task.subtasks || [] },
    });
  }

  function openCreateNoteModal() {
    if (board.strings.length === 0) {
      showToast("Tambahkan tali rami (+ Tali) terlebih dahulu untuk menjepit note");
      return;
    }
    openModal({
      title: "Sticky Note Baru",
      label: "Isi Catatan",
      placeholder: "Tulis catatan... (gunakan toolbar di atas untuk Bold, Italic, List, dll.)",
      value: "",
      showColors: true,
      color: "mustard",
      isNoteEditor: true,
      state: { mode: "create-note", color: "mustard" },
    });
  }

  function openEditNoteModal(id) {
    const item = board.items.find((it) => it.id === id);
    if (!item) return;
    const createdStr = formatShortTimestamp(item.createdAt);
    const updatedStr = formatShortTimestamp(item.updatedAt);
    const metaParts = [];
    if (createdStr) metaParts.push(`Dibuat ${createdStr}`);
    if (updatedStr && updatedStr !== createdStr) metaParts.push(`Diubah ${updatedStr}`);
    openModal({
      title: "Edit Sticky Note",
      label: "Isi Catatan",
      placeholder: "Tulis catatan...",
      value: item.text || "",
      showColors: true,
      color: item.color || "mustard",
      isNoteEditor: true,
      metaText: metaParts.join(" · "),
      state: { mode: "edit-note", id, color: item.color || "mustard" },
    });
  }

  function closeModal() {
    modalBackdropEl.classList.add("hidden");
    modalState = null;
    maybeAutoReturnToWallpaper();
  }

  function pickBestStringAndT() {
    let bestStr = board.strings[board.strings.length - 1];
    let minCount = Infinity;
    for (const s of board.strings) {
      const cnt = board.items.filter((it) => it.type === "note" && it.stringId === s.id).length;
      if (cnt < minCount) {
        minCount = cnt;
        bestStr = s;
      }
    }
    const existingTs = board.items
      .filter((it) => it.type === "note" && it.stringId === bestStr.id)
      .map((it) => (typeof it.t === "number" ? it.t : 0.5))
      .sort((a, b) => a - b);

    const stops = [0.08, ...existingTs, 0.92];
    let bestT = 0.5;
    let maxGap = -1;
    for (let i = 0; i < stops.length - 1; i++) {
      const gap = stops[i + 1] - stops[i];
      if (gap > maxGap) {
        maxGap = gap;
        bestT = (stops[i] + stops[i + 1]) * 0.5;
      }
    }
    return { stringId: bestStr.id, t: Number(bestT.toFixed(4)) };
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!modalState) return;
    const isNoteMode = modalState.mode === "create-note" || modalState.mode === "edit-note";
    const text = isNoteMode
      ? sanitizeNoteHtml(noteEditorEl.innerHTML)
      : itemTextEl.value.trim();

    if (isNoteMode) {
      if (!htmlToPlainText(text)) return;
    } else if (!text) {
      return;
    }

    const dueAtVal =
      modalState.mode === "add-task" || modalState.mode === "edit-task"
        ? taskDueInputEl.value.trim() || null
        : null;

    let animateRope = false;
    const nowIso = new Date().toISOString();

    if (modalState.mode === "create-whiteboard") {
      const span = { w: modalState.w, h: modalState.h };
      const free = findFirstFreeWhiteboardSlot(span.w, span.h);
      if (!free) {
        showToast("Tidak ada slot kosong tersisa");
        closeModal();
        return;
      }
      board.items.push({
        id: generateId("wb"),
        type: "whiteboard",
        title: text,
        tasks: [],
        slot: free,
        span,
      });
    } else if (modalState.mode === "edit-whiteboard") {
      const wb = board.items.find((it) => it.id === modalState.id);
      if (wb) wb.title = text;
    } else if (modalState.mode === "add-task") {
      addWhiteboardTask(modalState.boardId, text, dueAtVal, modalTaskPriority || null);
      closeModal();
      return;
    } else if (modalState.mode === "edit-task") {
      const wb = board.items.find((it) => it.id === modalState.boardId);
      const task = wb && wb.tasks ? wb.tasks.find((t) => t.id === modalState.taskId) : null;
      if (task) {
        task.text = text;
        if (dueAtVal) task.dueAt = dueAtVal;
        else delete task.dueAt;
        if (modalTaskPriority) task.priority = modalTaskPriority;
        else delete task.priority;
        const cleanSubs = modalTaskSubtasks.filter((s) => s && String(s.text || "").trim());
        if (cleanSubs.length > 0) task.subtasks = cleanSubs;
        else delete task.subtasks;
      }
    } else if (modalState.mode === "create-note") {
      if (board.strings.length === 0) {
        showToast("Tambahkan tali rami terlebih dahulu");
        closeModal();
        return;
      }
      const { stringId, t } = pickBestStringAndT();
      board.items.push({
        id: generateId("n"),
        type: "note",
        text,
        color: modalState.color || "mustard",
        stringId,
        t,
        createdAt: nowIso,
        updatedAt: nowIso,
        slot: { col: 1, row: 1 },
        span: { w: 1, h: 1 },
      });
      animateRope = true;
    } else if (modalState.mode === "edit-note") {
      const item = board.items.find((it) => it.id === modalState.id);
      if (item) {
        item.text = text;
        item.color = modalState.color || "mustard";
        if (!item.createdAt) item.createdAt = nowIso;
        item.updatedAt = nowIso;
      }
    }

    closeModal();
    renderBoard(animateRope);
    saveBoardData();
  }

  function syncCornerTrashBadge() {
    if (!cornerTrashBadgeEl || !board) return;
    const count = Array.isArray(board.trash) ? board.trash.length : 0;
    cornerTrashBadgeEl.textContent = count > 99 ? "99+" : String(count);
    cornerTrashBadgeEl.classList.toggle("hidden", count === 0);
  }

  // Kumpulkan semua zona interaktif (click/drag/input) & zona scroll (wheel) untuk WH_MOUSE_LL
  function collectInteractiveRects() {
    const dpr = window.devicePixelRatio || 1;
    const rects = [];
    const pushEl = (el, kind, pad = 0) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width >= 4 && r.height >= 4) {
        rects.push({
          kind,
          x: Math.round((r.left - pad) * dpr),
          y: Math.round((r.top - pad) * dpr),
          w: Math.round((r.width + pad * 2) * dpr),
          h: Math.round((r.height + pad * 2) * dpr),
        });
      }
    };

    if (cornerBrassPillEl && !IS_OVERLAY) {
      pushEl(cornerBrassPillEl, "interactive", 6);
    }

    document.querySelectorAll(".wb-list, .cal-agenda, .card--whiteboard, .card--calendar, .card--dock, .dock-grid").forEach((el) => pushEl(el, "wheel", 4));
    document.querySelectorAll(".card--whiteboard, .card--calendar, .card--player, .card--clock, .card--dock").forEach((el) => pushEl(el, "interactive", 8));
    // Padding 26px pada rak agar kontrol (− / + / ×) di bawah papan & handle resize di kanan selalu mudah diklik/drag
    document.querySelectorAll(".card--shelf").forEach((el) => pushEl(el, "interactive", 28));
    document.querySelectorAll(".card--caddy").forEach((el) => pushEl(el, "interactive"));
    document.querySelectorAll(".card--trash").forEach((el) => pushEl(el, "interactive"));
    document.querySelectorAll(".card--vault").forEach((el) => pushEl(el, "interactive", 8));
    document.querySelectorAll(".card--decor").forEach((el) => pushEl(el, "interactive", 8));
    document.querySelectorAll(".card--journal").forEach((el) => pushEl(el, "interactive"));
    document.querySelectorAll(".journal-bookend").forEach((el) => pushEl(el, "interactive", 6));
    document.querySelectorAll(".card--note, .card--polaroid").forEach((el) => pushEl(el, "interactive", 14));
    // Padding 14px pada pin agar tombol × hapus tali (top: -11px, right: -11px) selalu tertangkap hook!
    document.querySelectorAll(".string-pin").forEach((el) => pushEl(el, "interactive", 14));
    return rects;
  }

  let hitRectRaf = null;
  let hitRectSettleTimer = null;
  function syncInteractiveRects() {
    if (!hasTauri() || IS_OVERLAY) return;
    if (hitRectRaf !== null) cancelAnimationFrame(hitRectRaf);
    hitRectRaf = requestAnimationFrame(() => {
      hitRectRaf = null;
      const rects = collectInteractiveRects();
      window.__TAURI__.core.invoke("update_interactive_rects", { rects }).catch(() => {});
    });
    // Sinkronisasi ulang setelah transisi/fisika (240ms) agar hit-rect di Rust selalu 100% sesuai posisi akhir
    clearTimeout(hitRectSettleTimer);
    hitRectSettleTimer = setTimeout(() => {
      const rects = collectInteractiveRects();
      window.__TAURI__.core.invoke("update_interactive_rects", { rects }).catch(() => {});
    }, 240);
  }

  // Tutup jendela overlay transparan jika semua popover/modal di overlay sudah tertutup
  function maybeAutoReturnToWallpaper() {
    if (!IS_OVERLAY || !hasTauri()) return;
    const anyOpen =
      !caddyPopoverEl.classList.contains("hidden") ||
      !settingsPanelEl.classList.contains("hidden") ||
      !modalBackdropEl.classList.contains("hidden") ||
      !trashBackdropEl.classList.contains("hidden") ||
      !journalCreateBackdropEl.classList.contains("hidden") ||
      !journalLockBackdropEl.classList.contains("hidden") ||
      !journalReaderBackdropEl.classList.contains("hidden") ||
      !dockScBackdropEl.classList.contains("hidden") ||
      !vaultBackdropEl.classList.contains("hidden") ||
      !decorGalleryBackdropEl.classList.contains("hidden") ||
      (polaroidBackdropEl && !polaroidBackdropEl.classList.contains("hidden")) ||
      (clockBackdropEl && !clockBackdropEl.classList.contains("hidden")) ||
      (mailboxBackdropEl && !mailboxBackdropEl.classList.contains("hidden")) ||
      (calNoteBackdropEl && !calNoteBackdropEl.classList.contains("hidden")) ||
      (guideBackdropEl && !guideBackdropEl.classList.contains("hidden")) ||
      (floatingAlertWrapEl && !floatingAlertWrapEl.classList.contains("hidden")) ||
      (livingNotchHubEl && livingNotchHubEl.classList.contains("is-expanded")) ||
      (wbInlineAddBackdropEl && !wbInlineAddBackdropEl.classList.contains("hidden"));
    if (!anyOpen) {
      window.__TAURI__.core.invoke("close_overlay").catch(() => {});
    }
  }

  function needsKeyboardFocus(el) {
    if (!el) return false;
    if (el.closest(".wb-add-input")) return true;
    const btn = el.closest("button");
    if (btn && btn.textContent.trim() === "✎") return true;
    return false;
  }

  async function triggerAutoEditAction(targetEl) {
    if (!hasTauri() || IS_OVERLAY || !targetEl) return;

    const calEditBtn = targetEl.closest(".cal-note-act-btn--edit");
    if (calEditBtn && calEditBtn.dataset.calId && calEditBtn.dataset.noteId) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: {
          kind: "cal-note",
          calId: calEditBtn.dataset.calId,
          date: calEditBtn.dataset.noteDate || null,
          noteId: calEditBtn.dataset.noteId,
        },
      }).catch(() => {});
      return;
    }

    const dockEditBtn = targetEl.closest(".dock-keycap-edit");
    if (dockEditBtn && dockEditBtn.dataset.dockId && dockEditBtn.dataset.shortcutId) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: {
          kind: "dock-shortcut",
          dockId: dockEditBtn.dataset.dockId,
          shortcutId: dockEditBtn.dataset.shortcutId,
        },
      }).catch(() => {});
      return;
    }

    const inputEl = targetEl.closest(".wb-add-input");
    if (inputEl) {
      const boardId = inputEl.closest(".card--whiteboard")?.dataset.id;
      const formEl = inputEl.closest(".wb-add-form") || inputEl;
      const r = formEl.getBoundingClientRect();
      if (boardId) {
        await window.__TAURI__.core.invoke("open_overlay", {
          action: {
            kind: "add-task",
            boardId,
            rect: { left: r.left, top: r.top, width: r.width, height: r.height },
          },
        }).catch(() => {});
      }
      return;
    }

    const taskRow = targetEl.closest(".wb-task-item");
    if (taskRow) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "edit-task", boardId: taskRow.dataset.boardId, taskId: taskRow.dataset.taskId },
      }).catch(() => {});
      return;
    }

    const wbCard = targetEl.closest(".card--whiteboard");
    if (wbCard) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "edit-whiteboard", id: wbCard.dataset.id },
      }).catch(() => {});
      return;
    }

    const polaroidCard = targetEl.closest(".card--polaroid");
    if (polaroidCard) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "polaroid", id: polaroidCard.dataset.id },
      }).catch(() => {});
      return;
    }

    const noteCard = targetEl.closest(".card--note");
    if (noteCard) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "edit-note", id: noteCard.dataset.id },
      }).catch(() => {});
    }
  }

  function handleOverlayAction(action) {
    if (!IS_OVERLAY || !action) return;
    // Pastikan tema overlay selalu selaras dengan tema board saat ini
    const rawTheme = board && board.settings && board.settings.theme ? board.settings.theme : "retro";
    document.body.dataset.theme = THEME_LABELS[rawTheme] ? rawTheme : "retro";
    // Pastikan semua modal lain tertutup sebelum membuka aksi baru
    caddyPopoverEl.classList.add("hidden");
    settingsPanelEl.classList.add("hidden");
    modalBackdropEl.classList.add("hidden");
    trashBackdropEl.classList.add("hidden");
    journalCreateBackdropEl.classList.add("hidden");
    journalLockBackdropEl.classList.add("hidden");
    journalReaderBackdropEl.classList.add("hidden");
    dockScBackdropEl.classList.add("hidden");
    vaultBackdropEl.classList.add("hidden");
    decorGalleryBackdropEl.classList.add("hidden");
    if (polaroidBackdropEl) polaroidBackdropEl.classList.add("hidden");
    if (clockBackdropEl) clockBackdropEl.classList.add("hidden");
    if (mailboxBackdropEl) mailboxBackdropEl.classList.add("hidden");
    if (calNoteBackdropEl) calNoteBackdropEl.classList.add("hidden");
    if (guideBackdropEl) guideBackdropEl.classList.add("hidden");
    if (floatingAlertWrapEl) floatingAlertWrapEl.classList.add("hidden");
    if (action.kind !== "notch-hub" && livingNotchBackdropEl) {
      cancelNotchAutoHide();
      if (notchCollapseTimer) { clearTimeout(notchCollapseTimer); notchCollapseTimer = null; }
      livingNotchBackdropEl.classList.remove("is-expanded");
      if (livingNotchHubEl) livingNotchHubEl.classList.remove("is-expanded");
      livingNotchBackdropEl.classList.add("hidden");
    }
    if (wbInlineAddBackdropEl) wbInlineAddBackdropEl.classList.add("hidden");

    switch (action.kind) {
      case "caddy":
        syncCaddyUniqueMenuStates();
        positionCaddyPopover(action.rect || null);
        caddyPopoverEl.classList.remove("hidden");
        break;
      case "settings":
        toggleSettingsPanel(true);
        break;
      case "trash":
        openTrashModal();
        break;
      case "journal": {
        const book = board.items.find((it) => it.id === action.journalId && it.type === "journal");
        if (book) proceedOpenJournal(book);
        else maybeAutoReturnToWallpaper();
        break;
      }
      case "add-task":
        openInlineAddTask(action.boardId, action.rect || null);
        break;
      case "edit-task":
        openEditTaskModal(action.boardId, action.taskId);
        break;
      case "edit-whiteboard":
        openEditWhiteboardModal(action.id);
        break;
      case "edit-note":
        openEditNoteModal(action.id);
        break;
      case "dock-shortcut":
        openDockShortcutModal(action.dockId, action.shortcutId || null);
        break;
      case "vault":
        openVaultModal();
        break;
      case "decor-gallery":
        openDecorGallery();
        break;
      case "polaroid":
        openPolaroidModal(action.id || null);
        break;
      case "clock":
        openClockModal(action.id || null);
        break;
      case "mailbox":
        openMailboxModal();
        break;
      case "cal-note":
        openCalNoteModal(action.calId || null, action.date || null, action.noteId || null);
        break;
      case "alert":
        showFloatingAlertPopup(action);
        break;
      case "notch-hub":
        openLivingNotchHub(action.snapshot || {});
        break;
      default:
        maybeAutoReturnToWallpaper();
    }
  }

  // Virtual hover di Wallpaper Mode (karena WorkerW tidak menerima CSS :hover bawaan Windows)
  let lastHoveredCard = null;
  let lastHoveredTask = null;
  let lastHoveredCalNote = null;
  let lastHoveredPin = null;
  let lastHoveredKeycapWrap = null;
  let lastHoverPos = null;

  function updateWallpaperHover(clientX, clientY) {
    lastHoverPos = { x: clientX, y: clientY };
    const el = document.elementFromPoint(clientX, clientY);
    if (cornerBrassPillEl) {
      cornerBrassPillEl.classList.toggle("is-hovered", Boolean(el && el.closest("#corner-brass-pill")));
    }
    let card = el ? el.closest(".card") : null;
    const task = el ? el.closest(".wb-task-item") : null;
    const calNote = el ? el.closest(".cal-event-item--note") : null;
    let pin = el ? el.closest(".string-pin") : null;
    const keycapWrap = el ? el.closest(".dock-keycap-wrap") : null;

    // Toleransi kecil di sekitar rak agar pill tombol (− / + / ×) di bawah rak tetap terbuka saat kursor ke sana
    if (!card) {
      const shelves = sceneLayerEl.querySelectorAll(".card--shelf");
      for (const sh of shelves) {
        const r = sh.getBoundingClientRect();
        if (
          clientX >= r.left - 12 &&
          clientX <= r.right + 16 &&
          clientY >= r.top - 6 &&
          clientY <= r.bottom + 28
        ) {
          card = sh;
          break;
        }
      }
    }

    // Toleransi kecil di sekitar pin agar tombol × di sudut pin tetap terbuka saat kursor bergerak ke sana
    if (!pin) {
      const pins = sceneLayerEl.querySelectorAll(".string-pin");
      for (const p of pins) {
        const r = p.getBoundingClientRect();
        if (
          clientX >= r.left - 14 &&
          clientX <= r.right + 14 &&
          clientY >= r.top - 14 &&
          clientY <= r.bottom + 14
        ) {
          pin = p;
          break;
        }
      }
    }

    if (card !== lastHoveredCard) {
      if (lastHoveredCard) lastHoveredCard.classList.remove("is-hovered");
      if (card) card.classList.add("is-hovered");
      lastHoveredCard = card;
    }
    if (task !== lastHoveredTask) {
      if (lastHoveredTask) lastHoveredTask.classList.remove("is-hovered");
      if (task) task.classList.add("is-hovered");
      lastHoveredTask = task;
    }
    if (calNote !== lastHoveredCalNote) {
      if (lastHoveredCalNote) lastHoveredCalNote.classList.remove("is-hovered");
      if (calNote) calNote.classList.add("is-hovered");
      lastHoveredCalNote = calNote;
    }
    if (pin !== lastHoveredPin) {
      if (lastHoveredPin) lastHoveredPin.classList.remove("is-hovered");
      if (pin) pin.classList.add("is-hovered");
      lastHoveredPin = pin;
    }
    if (keycapWrap !== lastHoveredKeycapWrap) {
      if (lastHoveredKeycapWrap) lastHoveredKeycapWrap.classList.remove("is-hovered");
      if (keycapWrap) keycapWrap.classList.add("is-hovered");
      lastHoveredKeycapWrap = keycapWrap;
    }
  }

  // Forwarded mouse interaction dari WH_MOUSE_LL di Wallpaper Mode
  let synthDown = null;
  let lastNoteTap = { id: null, time: 0 };

  function handleWallpaperPointer(payload) {
    const dpr = window.devicePixelRatio || 1;
    const clientX = payload.x / dpr;
    const clientY = payload.y / dpr;

    if (payload.phase === "hover") {
      updateWallpaperHover(clientX, clientY);
      return;
    }

    if (payload.phase === "down") {
      // Pastikan virtual hover aktif sebelum hit-test agar tombol aksi di dalam pill pasti pointer-events: auto
      updateWallpaperHover(clientX, clientY);
      const target = document.elementFromPoint(clientX, clientY);
      if (!target) {
        synthDown = null;
        return;
      }

      if (needsKeyboardFocus(target)) {
        synthDown = null;
        triggerAutoEditAction(target);
        return;
      }

      synthDown = { target, x: clientX, y: clientY, moved: false };
      target.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX,
          clientY,
          button: 0,
          buttons: 1,
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
        })
      );
    } else if (payload.phase === "move") {
      if (!synthDown) return;
      if (!synthDown.moved && Math.hypot(clientX - synthDown.x, clientY - synthDown.y) >= DRAG_THRESHOLD_PX) {
        synthDown.moved = true;
      }
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          clientX,
          clientY,
          button: 0,
          buttons: 1,
          bubbles: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
        })
      );
    } else if (payload.phase === "up") {
      if (!synthDown) return;
      const downInfo = synthDown;
      synthDown = null;

      window.dispatchEvent(
        new PointerEvent("pointerup", {
          clientX,
          clientY,
          button: 0,
          buttons: 0,
          bubbles: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
        })
      );

      const downBtn = downInfo.target.closest("button");
      const dist = Math.hypot(clientX - downInfo.x, clientY - downInfo.y);
      if (downBtn && dist <= 22) {
        // Tombol aksi tidak pernah di-drag: tetap klik meski kursor sedikit bergeser saat melepas
        downBtn.click();
      } else if (!downInfo.moved) {
        const clickable = downInfo.target.closest(".wb-task-item");
        if (clickable) {
          clickable.click();
        } else {
          // Double-click pada Sticky Note di Wallpaper Mode -> langsung buka modal Edit Note
          const noteCard = downInfo.target.closest(".card--note");
          if (noteCard && noteCard.dataset.id) {
            const nowMs = Date.now();
            if (lastNoteTap.id === noteCard.dataset.id && nowMs - lastNoteTap.time <= 380) {
              lastNoteTap = { id: null, time: 0 };
              window.__TAURI__.core
                .invoke("open_overlay", { action: { kind: "edit-note", id: noteCard.dataset.id } })
                .catch(() => {});
            } else {
              lastNoteTap = { id: noteCard.dataset.id, time: nowMs };
            }
          }
        }
      }
      syncInteractiveRects();
    }
  }

  let wallpaperWheelRemainder = 0;
  function handleWallpaperWheel(payload) {
    const dpr = window.devicePixelRatio || 1;
    const clientX = payload.x / dpr;
    const clientY = payload.y / dpr;

    // Cek bounding-rect langsung pada kontainer scroll, lalu fallback ke kartu induknya
    let listEl = null;
    for (const el of document.querySelectorAll(".wb-list, .cal-agenda, .dock-grid")) {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        listEl = el;
        break;
      }
    }
    if (!listEl) {
      for (const [cardSel, innerSel] of [
        [".card--whiteboard", ".wb-list"],
        [".card--calendar", ".cal-agenda"],
        [".card--dock", ".dock-grid"],
      ]) {
        for (const card of document.querySelectorAll(cardSel)) {
          const r = card.getBoundingClientRect();
          if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
            listEl = card.querySelector(innerSel);
            break;
          }
        }
        if (listEl) break;
      }
    }
    if (listEl) {
      // Mendukung baik mouse wheel (120 per notch) maupun Precision Touchpad (delta kecil beruntun)
      const raw = Number(payload.deltaY || 0);
      if (!raw) return;
      const step = raw * 0.5 + wallpaperWheelRemainder;
      const whole = step > 0 ? Math.floor(step) : Math.ceil(step);
      wallpaperWheelRemainder = step - whole;
      if (whole !== 0) {
        listEl.scrollTop += whole;
      }
    }
  }

  // Wire Mini Brass Pill (Pojok Kanan Bawah) & Caddy popover events
  if (btnCornerTools) {
    btnCornerTools.addEventListener("click", (e) => {
      e.stopPropagation();
      openCaddyPopoverFromUI(btnCornerTools);
    });
  }
  if (btnCornerTrash) {
    btnCornerTrash.addEventListener("click", (e) => {
      e.stopPropagation();
      openTrashModalFromUI();
    });
  }

  btnAddWhiteboard.addEventListener("click", () => {
    closeCaddyPopover(false);
    openCreateWhiteboardModal();
  });
  btnAddJournal.addEventListener("click", () => {
    closeCaddyPopover(false);
    openCreateJournalModal();
  });
  btnAddCalendar.addEventListener("click", () => {
    closeCaddyPopover(false);
    addNewCalendarWidget();
    maybeAutoReturnToWallpaper();
  });
  if (btnAddPlayer) {
    btnAddPlayer.addEventListener("click", () => {
      closeCaddyPopover(false);
      addNewPlayerWidget();
      maybeAutoReturnToWallpaper();
    });
  }
  if (btnAddDock) {
    btnAddDock.addEventListener("click", () => {
      closeCaddyPopover(false);
      addNewDockWidget();
      maybeAutoReturnToWallpaper();
    });
  }
  if (btnAddVault) {
    btnAddVault.addEventListener("click", () => {
      closeCaddyPopover(false);
      addNewVaultWidget();
      maybeAutoReturnToWallpaper();
    });
  }
  if (btnCornerFeedback) {
    btnCornerFeedback.addEventListener("click", (e) => {
      e.stopPropagation();
      setFeedbackReleaseBadge(false);
      openMailboxModalFromUI();
    });
  }
  if (mailboxCloseBtn) mailboxCloseBtn.addEventListener("click", closeMailboxModal);
  if (mailboxBackdropEl) {
    mailboxBackdropEl.addEventListener("click", (e) => {
      if (e.target === mailboxBackdropEl) closeMailboxModal();
    });
  }
  mailboxTabBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchMailboxTab(btn.dataset.mbTab));
  });
  mailboxCategoryBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      mailboxSelectedCategory = btn.dataset.mbCat || "Saran Fitur";
      mailboxCategoryBtns.forEach((b) => b.classList.toggle("active", b === btn));
    });
  });
  if (mailboxEndpointSaveBtn) {
    mailboxEndpointSaveBtn.addEventListener("click", () => {
      if (!board) return;
      if (!board.settings) board.settings = {};
      board.settings.feedbackEndpoint = (mailboxEndpointInputEl && mailboxEndpointInputEl.value.trim()) || "";
      saveBoardData();
      syncMailboxEndpointUI();
      showToast(board.settings.feedbackEndpoint ? "URL Google Sheets tersimpan" : "URL Google Sheets dihapus");
    });
  }
  if (mailboxSendFormEl) mailboxSendFormEl.addEventListener("submit", handleMailboxSubmit);
  if (mailboxRefreshStatusBtn) mailboxRefreshStatusBtn.addEventListener("click", () => refreshMailboxBoard(false));
  if (mailboxRefreshRankBtn) mailboxRefreshRankBtn.addEventListener("click", () => refreshMailboxBoard(false));

  // Wire Calendar Note + Reminder Modal events
  if (calNoteFormEl) calNoteFormEl.addEventListener("submit", handleCalNoteSubmit);
  if (calNoteCloseBtn) calNoteCloseBtn.addEventListener("click", closeCalNoteModal);
  if (calNoteCancelBtn) calNoteCancelBtn.addEventListener("click", closeCalNoteModal);
  if (calNoteBackdropEl) {
    calNoteBackdropEl.addEventListener("click", (e) => {
      if (e.target === calNoteBackdropEl) closeCalNoteModal();
    });
  }
  if (calNoteDeleteBtn) {
    calNoteDeleteBtn.addEventListener("click", () => {
      if (calNoteModalState && calNoteModalState.calId && calNoteModalState.noteId) {
        const { calId, noteId } = calNoteModalState;
        deleteCalNoteById(calId, noteId);
        closeCalNoteModal();
      }
    });
  }
  if (btnOpenDecorGallery) {
    btnOpenDecorGallery.addEventListener("click", () => {
      closeCaddyPopover(false);
      openDecorGallery();
    });
  }

  // Wire App Dock Shortcut modal events
  dockScFormEl.addEventListener("submit", handleDockShortcutSubmit);
  dockScCloseBtn.addEventListener("click", closeDockShortcutModal);
  dockScCancelBtn.addEventListener("click", closeDockShortcutModal);
  dockScDeleteBtn.addEventListener("click", deleteDockShortcutCurrent);
  dockScBackdropEl.addEventListener("click", (e) => {
    if (e.target === dockScBackdropEl) closeDockShortcutModal();
  });
  dockScIconEl.addEventListener("input", () => {
    if (dockScModalState && dockScIconEl.value.trim()) {
      dockScModalState.appIconDataUrl = null;
      syncDockAppIconPreview();
    }
    renderDockIconPicker(dockScIconEl.value.trim());
  });
  if (dockScAppIconClearBtn) {
    dockScAppIconClearBtn.addEventListener("click", () => {
      if (dockScModalState) dockScModalState.appIconDataUrl = null;
      syncDockAppIconPreview();
      if (!dockScIconEl.value.trim()) dockScIconEl.value = "vscode";
      renderDockIconPicker(dockScIconEl.value.trim());
    });
  }
  if (dockScSearchEl) {
    const triggerSearch = () => {
      if (dockSearchTimer) clearTimeout(dockSearchTimer);
      dockSearchTimer = setTimeout(() => {
        runDockAppSearch(dockScSearchEl.value);
      }, 70);
    };
    dockScSearchEl.addEventListener("input", triggerSearch);
    dockScSearchEl.addEventListener("focus", triggerSearch);
    document.addEventListener("pointerdown", (e) => {
      if (!dockScResultsEl || dockScResultsEl.classList.contains("hidden")) return;
      if (!e.target.closest(".dock-app-search-wrap")) {
        hideDockAppResults();
      }
    });
  }
  dockScColorBtns.forEach((btn) => {
    btn.addEventListener("click", () => selectDockKeycapColor(btn.dataset.kcolor));
  });

  // Wire Mini Password Vault modal events
  vaultCloseBtn.addEventListener("click", closeVaultModal);
  vaultBackdropEl.addEventListener("click", (e) => {
    if (e.target === vaultBackdropEl) closeVaultModal();
  });
  vaultAuthFormEl.addEventListener("submit", handleVaultAuthSubmit);
  vaultBtnLockEl.addEventListener("click", lockVaultFromUI);
  vaultBtnAddEl.addEventListener("click", () => {
    vaultEditingEntryId = null;
    vaultEntryServiceEl.value = "";
    vaultEntryUserEl.value = "";
    vaultEntryPassEl.value = "";
    vaultEntryFormEl.classList.remove("hidden");
    vaultEntryServiceEl.focus();
  });
  vaultEntryCancelBtn.addEventListener("click", () => {
    vaultEntryFormEl.classList.add("hidden");
    vaultEditingEntryId = null;
  });
  vaultEntryFormEl.addEventListener("submit", handleVaultEntrySubmit);
  vaultSearchInputEl.addEventListener("input", renderVaultList);

  // Wire Decor Gallery modal events
  decorGalleryCloseBtn.addEventListener("click", closeDecorGallery);
  decorGalleryBackdropEl.addEventListener("click", (e) => {
    if (e.target === decorGalleryBackdropEl) closeDecorGallery();
  });

  // Wire Polaroid modal events
  if (btnAddPolaroid) {
    btnAddPolaroid.addEventListener("click", () => {
      closeCaddyPopover(false);
      openPolaroidModal(null);
    });
  }
  if (btnAddClock) {
    btnAddClock.addEventListener("click", () => {
      closeCaddyPopover(false);
      addNewClockWidget();
      maybeAutoReturnToWallpaper();
    });
  }
  if (clockFormEl) clockFormEl.addEventListener("submit", handleClockSubmit);
  if (clockCloseBtn) clockCloseBtn.addEventListener("click", closeClockModal);
  if (clockCancelBtn) clockCancelBtn.addEventListener("click", closeClockModal);
  if (clockBackdropEl) {
    clockBackdropEl.addEventListener("click", (e) => {
      if (e.target === clockBackdropEl) closeClockModal();
    });
  }
  if (clockAlarmAddBtn) {
    clockAlarmAddBtn.addEventListener("click", () => {
      addClockAlarmFromModal();
    });
  }
  if (clockTestRingBtn) {
    clockTestRingBtn.addEventListener("click", () => {
      playFlipClockChime();
      const clockId = clockModalItemId;
      if (clockBackdropEl) clockBackdropEl.classList.add("hidden");
      showFloatingAlertPopup({
        icon: "🔔",
        title: "Tes Notifikasi Always-On-Top",
        desc: "Notifikasi Flip Clock muncul di atas semua jendela!",
        clockId,
        allowSnooze: true,
      });
    });
  }
  if (clockTimerStopBtn) {
    clockTimerStopBtn.addEventListener("click", () => {
      const item = board.items.find((it) => it.id === clockModalItemId && it.type === "clock");
      if (item) {
        item.timerEndMs = null;
        item.timerLabel = null;
        saveBoardData();
        syncClockModalTimerUI(item);
      }
      tickFlipClocks();
      showToast("⏱ Timer dihentikan");
    });
  }
  clockTimerPresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mins = Number(btn.dataset.mins || 25);
      const endMs = Date.now() + mins * 60 * 1000;
      const label = mins === 25 ? "Fokus (25 mnt)" : `${mins} mnt`;
      const item = board.items.find((it) => it.id === clockModalItemId && it.type === "clock");
      if (item) {
        // Timer disimpan terpisah di timerEndMs & timerLabel — TIDAK menyentuh daftar alarms!
        item.timerEndMs = endMs;
        item.timerLabel = label;
        saveBoardData();
        syncClockModalTimerUI(item);
      }
      closeClockModal();
      tickFlipClocks();
      showToast(`⏱ Timer ${mins} menit dimulai (alarm harian tetap aman)`);
    });
  });

  // Wire Floating Always-On-Top Alert Popup buttons
  if (floatingAlertPrimaryBtn) {
    floatingAlertPrimaryBtn.addEventListener("click", () => {
      const pAct = activeAlertState && activeAlertState.primaryAction;
      if (pAct) {
        if (pAct.kind === "open-url" && pAct.url) {
          if (hasTauri()) {
            window.__TAURI__.core.invoke("open_external_url", { url: pAct.url }).catch(() => {});
          } else {
            window.open(pAct.url, "_blank");
          }
        } else if (pAct.kind === "complete-task" && hasTauri()) {
          window.__TAURI__.core.invoke("emit_clock_action", { action: pAct }).catch(() => {});
        }
      }
      closeFloatingAlertPopup();
    });
  }
  if (floatingAlertStopBtn) {
    floatingAlertStopBtn.addEventListener("click", () => {
      if (hasTauri()) {
        window.__TAURI__.core.invoke("emit_clock_action", { action: { kind: "stop" } }).catch(() => {});
      } else {
        stopClockRinging();
      }
      closeFloatingAlertPopup();
    });
  }
  if (floatingAlertCloseBtn) {
    floatingAlertCloseBtn.addEventListener("click", () => {
      if (hasTauri()) {
        window.__TAURI__.core.invoke("emit_clock_action", { action: { kind: "stop" } }).catch(() => {});
      } else {
        stopClockRinging();
      }
      closeFloatingAlertPopup();
    });
  }
  if (floatingAlertSnoozeBtn) {
    floatingAlertSnoozeBtn.addEventListener("click", () => {
      const snoozeTask = activeAlertState && activeAlertState.snoozeTask;
      if (snoozeTask && hasTauri()) {
        window.__TAURI__.core
          .invoke("emit_clock_action", {
            action: { kind: "snooze-task", boardId: snoozeTask.boardId, taskId: snoozeTask.taskId, minutes: 5 },
          })
          .catch(() => {});
        closeFloatingAlertPopup();
        return;
      }
      const snoozeLabel = (activeAlertState && activeAlertState.desc) || "Pengingat";
      const snoozeClockId = (activeAlertState && activeAlertState.clockId) || null;
      if (hasTauri()) {
        window.__TAURI__.core
          .invoke("emit_clock_action", {
            action: { kind: "snooze", minutes: 5, label: snoozeLabel, clockId: snoozeClockId },
          })
          .catch(() => {});
      }
      closeFloatingAlertPopup();
    });
  }

  // Wire Living Dynamic Notch Hub (Hover tepi atas tengah layar + auto-hide saat kursor keluar)
  if (livingNotchBackdropEl) {
    livingNotchBackdropEl.addEventListener("pointerdown", (e) => {
      if (e.target === livingNotchBackdropEl) closeLivingNotchHub(true);
    });
    livingNotchBackdropEl.addEventListener("pointermove", (e) => {
      if (!livingNotchHubEl || !livingNotchHubEl.classList.contains("is-expanded")) return;
      if (isPointInNotchGraceZone(e.clientX, e.clientY)) {
        cancelNotchAutoHide();
      } else {
        scheduleNotchAutoHide(220);
      }
    });
  }
  if (livingNotchHubEl) {
    livingNotchHubEl.addEventListener("pointerenter", cancelNotchAutoHide);
  }
  if (IS_OVERLAY) {
    document.addEventListener("mouseleave", () => {
      if (livingNotchHubEl && livingNotchHubEl.classList.contains("is-expanded")) {
        scheduleNotchAutoHide(200);
      }
    });
    window.addEventListener("blur", () => {
      if (livingNotchHubEl && livingNotchHubEl.classList.contains("is-expanded")) {
        closeLivingNotchHub(true);
      }
    });
  }
  if (notchTodoInputEl) {
    notchTodoInputEl.addEventListener("focus", cancelNotchAutoHide);
    notchTodoInputEl.addEventListener("blur", () => scheduleNotchAutoHide(320));
  }
  notchTabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchNotchTab(btn.dataset.notchTab || "home");
    });
  });
  notchFocusPresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mins = Number(btn.dataset.mins) || 25;
      if (hasTauri()) {
        window.__TAURI__.core
          .invoke("emit_clock_action", { action: { kind: "start-timer", minutes: mins } })
          .catch(() => {});
      }
      renderNotchFocusPane({ text: `${String(mins).padStart(2, "0")}:00`, label: `Fokus ${mins} mnt` }, []);
    });
  });
  if (notchFocusStopBtn) {
    notchFocusStopBtn.addEventListener("click", () => {
      if (hasTauri()) {
        window.__TAURI__.core
          .invoke("emit_clock_action", { action: { kind: "stop-timer" } })
          .catch(() => {});
      }
      renderNotchFocusPane(null, []);
    });
  }
  if (notchHubCloseBtn) {
    notchHubCloseBtn.addEventListener("click", () => closeLivingNotchHub(true));
  }
  function openModalFromNotch(kind) {
    cancelNotchAutoHide();
    if (notchCollapseTimer) { clearTimeout(notchCollapseTimer); notchCollapseTimer = null; }
    if (livingNotchBackdropEl) {
      livingNotchBackdropEl.classList.remove("is-expanded");
      livingNotchBackdropEl.classList.add("hidden");
    }
    if (livingNotchHubEl) livingNotchHubEl.classList.remove("is-expanded");
    if (hasTauri()) {
      window.__TAURI__.core.invoke("open_overlay", { action: { kind } }).catch(() => {});
    }
  }
  if (notchActVaultBtn) {
    notchActVaultBtn.addEventListener("click", () => openModalFromNotch("vault"));
  }
  if (notchActMailboxBtn) {
    notchActMailboxBtn.addEventListener("click", () => openModalFromNotch("mailbox"));
  }
  if (notchActSettingsBtn) {
    notchActSettingsBtn.addEventListener("click", () => openModalFromNotch("settings"));
  }
  if (notchBtnPrev) {
    notchBtnPrev.addEventListener("click", () => {
      if (hasTauri()) window.__TAURI__.core.invoke("smtc_control", { action: "prev" }).catch(() => {});
    });
  }
  if (notchBtnPlay) {
    notchBtnPlay.addEventListener("click", () => {
      if (hasTauri()) window.__TAURI__.core.invoke("smtc_control", { action: "toggle" }).catch(() => {});
    });
  }
  if (notchBtnNext) {
    notchBtnNext.addEventListener("click", () => {
      if (hasTauri()) window.__TAURI__.core.invoke("smtc_control", { action: "next" }).catch(() => {});
    });
  }
  if (notchAgendaMeetBtn) {
    notchAgendaMeetBtn.addEventListener("click", () => {
      if (!notchMeetUrl) return;
      if (hasTauri()) {
        window.__TAURI__.core.invoke("open_external_url", { url: notchMeetUrl }).catch(() => {});
      } else {
        window.open(notchMeetUrl, "_blank");
      }
      closeLivingNotchHub();
    });
  }
  if (notchTodoFormEl && notchTodoInputEl) {
    notchTodoFormEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = notchTodoInputEl.value.trim();
      if (!text || !board) return;
      const firstWb = board.items.find((it) => it.type === "whiteboard");
      if (!firstWb) {
        showToast("Tambahkan widget To-Do List di papan terlebih dahulu");
        return;
      }
      addWhiteboardTask(firstWb.id, text, null);
      notchTodoInputEl.value = "";
      showToast(`📌 Ditambahkan ke ${firstWb.title || "To-Do List"}`);
      closeLivingNotchHub();
    });
  }
  if (polaroidFormEl) {
    polaroidFormEl.addEventListener("submit", handlePolaroidSubmit);
  }
  if (polaroidCloseBtn) polaroidCloseBtn.addEventListener("click", closePolaroidModal);
  if (polaroidCancelBtn) polaroidCancelBtn.addEventListener("click", closePolaroidModal);
  if (polaroidBackdropEl) {
    polaroidBackdropEl.addEventListener("click", (e) => {
      if (e.target === polaroidBackdropEl) closePolaroidModal();
    });
  }
  if (polaroidDeleteBtn) {
    polaroidDeleteBtn.addEventListener("click", () => {
      if (polaroidModalState && polaroidModalState.id) {
        const delId = polaroidModalState.id;
        deleteItem(delId);
        closePolaroidModal();
      }
    });
  }
  if (polaroidPickBtn && polaroidFileInputEl) {
    polaroidPickBtn.addEventListener("click", () => polaroidFileInputEl.click());
    polaroidFileInputEl.addEventListener("change", async () => {
      const file = polaroidFileInputEl.files && polaroidFileInputEl.files[0];
      if (!file || !polaroidModalState) return;
      try {
        const res = await compressImageFileToDataUrl(file, 600);
        polaroidModalState.imageData = res.dataUrl;
        polaroidModalState.polaroidRatio = res.ratio;
        updatePolaroidPreviewUI();
      } catch (err) {
        showToast(String(err));
      }
    });
  }
  polaroidSizeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!polaroidModalState) return;
      polaroidModalState.polaroidSize = btn.dataset.psize || "md";
      updatePolaroidPreviewUI();
    });
  });
  if (polaroidCaptionInputEl) {
    polaroidCaptionInputEl.addEventListener("input", updatePolaroidPreviewUI);
  }

  // Wire Theme Picker & Settings Tab buttons
  themeCardBtns.forEach((btn) => {
    btn.addEventListener("click", () => applyThemeChange(btn.dataset.themeId));
  });
  settingsTabBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchSettingsTab(btn.dataset.settingsTab));
  });
  if (btnCheckUpdate) {
    btnCheckUpdate.addEventListener("click", () => checkAppUpdate(false));
  }
  if (btnInstallUpdate) {
    btnInstallUpdate.addEventListener("click", () => installAppUpdate());
  }
  if (btnOpenQuickGuide) {
    btnOpenQuickGuide.addEventListener("click", openQuickGuideModal);
  }
  if (btnSpawnGuideBook) {
    btnSpawnGuideBook.addEventListener("click", () => {
      spawnGuideBookOnShelf();
      toggleSettingsPanel(false);
      maybeAutoReturnToWallpaper();
    });
  }
  if (guideCloseBtn) guideCloseBtn.addEventListener("click", closeQuickGuideModal);
  if (guideDoneBtn) guideDoneBtn.addEventListener("click", closeQuickGuideModal);
  if (guideSpawnBookBtn) {
    guideSpawnBookBtn.addEventListener("click", () => {
      spawnGuideBookOnShelf();
      closeQuickGuideModal();
    });
  }
  if (guideBackdropEl) {
    guideBackdropEl.addEventListener("click", (e) => {
      if (e.target === guideBackdropEl) closeQuickGuideModal();
    });
  }
  if (inputAutostartEl) {
    inputAutostartEl.addEventListener("change", async () => {
      if (!hasTauri()) return;
      const desired = Boolean(inputAutostartEl.checked);
      inputAutostartEl.disabled = true;
      try {
        const actual = await window.__TAURI__.core.invoke("set_autostart_enabled", { enabled: desired });
        inputAutostartEl.checked = Boolean(actual);
        showToast(actual ? "Autostart saat Windows menyala diaktifkan" : "Autostart dinonaktifkan");
      } catch (err) {
        inputAutostartEl.checked = !desired;
        showToast(`Gagal mengubah autostart: ${err}`);
      } finally {
        inputAutostartEl.disabled = false;
      }
    });
  }
  alertStyleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!board) return;
      if (!board.settings) board.settings = {};
      const nextStyle = btn.dataset.alertStyle === "pill" ? "pill" : "notch";
      board.settings.alertStyle = nextStyle;
      syncAlertStyleUI();
      saveBoardData();
      showToast(nextStyle === "pill" ? "Gaya notifikasi: Floating Dynamic Island Pill" : "Gaya notifikasi: Top-Center Dynamic Notch");
    });
  });
  notchVisBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!board) return;
      if (!board.settings) board.settings = {};
      const nextVis = btn.dataset.notchVis || "auto";
      board.settings.livingNotchVisibility = nextVis;
      board.settings.livingNotch = nextVis !== "off";
      syncLivingNotchSetting();
      saveBoardData();
      const label =
        nextVis === "always"
          ? "✨ Living Notch: Selalu Tampil"
          : nextVis === "off"
          ? "Living Notch dinonaktifkan"
          : "✨ Living Notch: Otomatis saat ada aplikasi";
      showToast(label);
    });
  });
  notchThemeModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!board) return;
      if (!board.settings) board.settings = {};
      const nextMode = btn.dataset.notchTheme === "stealth" ? "stealth" : "theme";
      board.settings.notchThemeMode = nextMode;
      applyNotchThemeModeUI();
      saveBoardData();
      showToast(nextMode === "stealth" ? "Notch: Stealth Dark aktif" : "Notch: Mengikuti Tema Papan");
    });
  });
  notchIdleModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!board) return;
      if (!board.settings) board.settings = {};
      const nextIdle = btn.dataset.notchIdle === "clock" ? "clock" : "thin";
      board.settings.livingNotchIdleMode = nextIdle;
      syncLivingNotchSetting();
      saveBoardData();
      showToast(nextIdle === "clock" ? "Gaya idle Notch: Jam Saat Ini" : "Gaya idle Notch: Garis Tipis");
    });
  });
  if (btnTestAlertStyle) {
    btnTestAlertStyle.addEventListener("click", () => {
      playFlipClockChime();
      toggleSettingsPanel(false);
      showFloatingAlertPopup({
        icon: "🔔",
        title: "Tes Notifikasi",
        desc: getActiveAlertStyle() === "pill" ? "Dynamic Island Pill aktif!" : "Dynamic Notch aktif!",
        allowSnooze: true,
      });
    });
  }

  // Wire Inline Floating To-Do Add Bar events
  if (wbInlineAddBackdropEl && wbInlineAddBarEl) {
    wbInlineAddBackdropEl.addEventListener("pointerdown", (e) => {
      if (e.target === wbInlineAddBackdropEl) closeInlineAddTask();
    });
    if (wbInlinePrioBtn) {
      wbInlinePrioBtn.addEventListener("click", () => {
        const idx = PRIORITY_ORDER.indexOf(normalizePriority(wbInlineAddPriority));
        wbInlineAddPriority = PRIORITY_ORDER[(idx + 1) % PRIORITY_ORDER.length];
        syncInlinePrioBtnUI();
        if (wbInlineAddTextEl) wbInlineAddTextEl.focus();
      });
    }
    if (wbInlineDueToggleEl && wbInlineDueWrapEl) {
      wbInlineDueToggleEl.addEventListener("click", () => {
        const willShow = wbInlineDueWrapEl.classList.contains("hidden");
        wbInlineDueWrapEl.classList.toggle("hidden", !willShow);
        wbInlineDueToggleEl.classList.toggle("is-active", willShow);
        if (willShow && wbInlineAddDueEl) wbInlineAddDueEl.focus();
      });
    }
    if (wbInlineDueClearEl && wbInlineAddDueEl) {
      wbInlineDueClearEl.addEventListener("click", () => {
        wbInlineAddDueEl.value = "";
        if (wbInlineDueWrapEl) wbInlineDueWrapEl.classList.add("hidden");
        if (wbInlineDueToggleEl) wbInlineDueToggleEl.classList.remove("is-active");
        if (wbInlineAddTextEl) wbInlineAddTextEl.focus();
      });
    }
    wbInlineAddBarEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = wbInlineAddTextEl ? wbInlineAddTextEl.value.trim() : "";
      if (!text || !wbInlineAddBoardId) {
        closeInlineAddTask();
        return;
      }
      const dueRaw = wbInlineAddDueEl ? wbInlineAddDueEl.value.trim() : "";
      const dueIso = dueRaw ? new Date(dueRaw).toISOString() : null;
      const targetBoardId = wbInlineAddBoardId;
      const prioVal = wbInlineAddPriority || null;
      closeInlineAddTask();
      addWhiteboardTask(targetBoardId, text, dueIso, prioVal);
    });
  }
  function renderModalSubtasksList() {
    if (!taskSubtasksListEl) return;
    taskSubtasksListEl.innerHTML = "";
    for (const st of modalTaskSubtasks) {
      const row = document.createElement("div");
      row.className = `task-subtask-edit-row${st.done ? " is-done" : ""}`;
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = Boolean(st.done);
      chk.addEventListener("change", () => {
        st.done = chk.checked;
        row.classList.toggle("is-done", st.done);
      });
      const txt = document.createElement("span");
      txt.textContent = st.text;
      const del = document.createElement("button");
      del.type = "button";
      del.className = "task-subtask-del-btn";
      del.textContent = "×";
      del.title = "Hapus sub-tugas";
      del.addEventListener("click", () => {
        modalTaskSubtasks = modalTaskSubtasks.filter((x) => x.id !== st.id);
        renderModalSubtasksList();
      });
      row.appendChild(chk);
      row.appendChild(txt);
      row.appendChild(del);
      taskSubtasksListEl.appendChild(row);
    }
  }

  function addModalSubtaskFromInput() {
    if (!taskSubtaskInputEl) return;
    const text = taskSubtaskInputEl.value.trim();
    if (!text) return;
    modalTaskSubtasks.push({ id: generateId("st"), text, done: false });
    taskSubtaskInputEl.value = "";
    renderModalSubtasksList();
    taskSubtaskInputEl.focus();
  }

  if (taskSubtaskAddBtn) {
    taskSubtaskAddBtn.addEventListener("click", addModalSubtaskFromInput);
  }
  if (taskSubtaskInputEl) {
    taskSubtaskInputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addModalSubtaskFromInput();
      }
    });
  }

  taskPriorityChips.forEach((btn) => {
    btn.addEventListener("click", () => {
      modalTaskPriority = normalizePriority(btn.dataset.prio || "");
      taskPriorityChips.forEach((b) => {
        b.classList.toggle("active", (b.dataset.prio || "") === modalTaskPriority);
      });
    });
  });
  btnGoogleConnect.addEventListener("click", startGoogleLogin);
  btnGoogleSync.addEventListener("click", () => fetchCalendarMonthEvents(true));
  btnGoogleDisconnect.addEventListener("click", disconnectGoogle);

  // Wire Journal Create / Lock / Reader events
  journalCreateColorBtns.forEach((btn) => {
    btn.addEventListener("click", () => selectJournalCreateColor(btn.dataset.jcolor));
  });
  journalCreateFormEl.addEventListener("submit", handleCreateJournalSubmit);
  journalCreateCloseBtn.addEventListener("click", closeCreateJournalModal);
  journalCreateCancelBtn.addEventListener("click", closeCreateJournalModal);
  journalCreateBackdropEl.addEventListener("click", (e) => {
    if (e.target === journalCreateBackdropEl) closeCreateJournalModal();
  });

  journalLockFormEl.addEventListener("submit", handleJournalUnlockSubmit);
  journalLockCloseBtn.addEventListener("click", closeJournalLockModal);
  journalLockCancelBtn.addEventListener("click", closeJournalLockModal);
  journalLockBackdropEl.addEventListener("click", (e) => {
    if (e.target === journalLockBackdropEl) closeJournalLockModal();
  });

  journalReaderCloseBtn.addEventListener("click", closeJournalReader);
  journalReaderBackdropEl.addEventListener("click", (e) => {
    if (e.target === journalReaderBackdropEl) closeJournalReader();
  });

  journalReaderTitleEl.addEventListener("input", () => {
    const book = getActiveJournal();
    if (!book) return;
    book.title = journalReaderTitleEl.value.trim() || "Jurnal";
    scheduleJournalAutoSave();
  });

  journalReaderColorBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const book = getActiveJournal();
      if (!book) return;
      book.color = btn.dataset.jcolor;
      renderJournalReader();
      renderBoard(false);
      saveBoardData();
    });
  });

  journalBtnPasswordEl.addEventListener("click", () => {
    journalPwNewEl.value = "";
    journalPwBarEl.classList.toggle("hidden");
    if (!journalPwBarEl.classList.contains("hidden")) {
      journalPwNewEl.focus();
    }
  });

  journalPwCancelBtn.addEventListener("click", () => {
    journalPwBarEl.classList.add("hidden");
  });

  journalPwSaveBtn.addEventListener("click", async () => {
    const book = getActiveJournal();
    if (!book) return;
    const val = journalPwNewEl.value;
    if (val) {
      book.passwordHash = await hashPassword(val);
      showToast("Password jurnal disimpan 🔒");
    } else {
      delete book.passwordHash;
      showToast("Kunci password jurnal dihapus");
    }
    journalPwBarEl.classList.add("hidden");
    renderJournalReader();
    renderBoard(false);
    saveBoardData();
  });

  journalBtnDeleteEl.addEventListener("click", () => {
    const id = activeJournalId;
    if (!id) return;
    clearTimeout(journalSaveTimer);
    journalReaderBackdropEl.classList.add("hidden");
    activeJournalId = null;
    deleteItem(id);
    maybeAutoReturnToWallpaper();
  });

  journalAddPageBtn.addEventListener("click", addJournalPageAndFlip);
  pageRightAddBtn.addEventListener("click", addJournalPageAndFlip);
  bookPrevBtn.addEventListener("click", () => turnBookSpread(-1));
  bookNextBtn.addEventListener("click", () => turnBookSpread(1));

  pageLeftDelBtn.addEventListener("click", () => deleteJournalPageAt(activeSpreadIndex * 2));
  pageRightDelBtn.addEventListener("click", () => deleteJournalPageAt(activeSpreadIndex * 2 + 1));

  pageLeftTitleEl.addEventListener("input", () => {
    const book = getActiveJournal();
    const page = book && book.pages[activeSpreadIndex * 2];
    if (!page) return;
    page.title = pageLeftTitleEl.value;
    scheduleJournalAutoSave();
  });

  pageLeftContentEl.addEventListener("input", () => {
    const book = getActiveJournal();
    const page = book && book.pages[activeSpreadIndex * 2];
    if (!page) return;
    page.content = pageLeftContentEl.value;
    updateBookWordCount(book);
    scheduleJournalAutoSave();
  });

  pageRightTitleEl.addEventListener("input", () => {
    const book = getActiveJournal();
    const page = book && book.pages[activeSpreadIndex * 2 + 1];
    if (!page) return;
    page.title = pageRightTitleEl.value;
    scheduleJournalAutoSave();
  });

  pageRightContentEl.addEventListener("input", () => {
    const book = getActiveJournal();
    const page = book && book.pages[activeSpreadIndex * 2 + 1];
    if (!page) return;
    page.content = pageRightContentEl.value;
    updateBookWordCount(book);
    scheduleJournalAutoSave();
  });
  btnAddString.addEventListener("click", () => {
    closeCaddyPopover(false);
    addNewStringLine();
    maybeAutoReturnToWallpaper();
  });
  btnAddShelf.addEventListener("click", () => {
    closeCaddyPopover(false);
    addNewShelf();
    maybeAutoReturnToWallpaper();
  });
  btnAddNote.addEventListener("click", () => {
    closeCaddyPopover(false);
    openCreateNoteModal();
  });
  btnSettings.addEventListener("click", async (e) => {
    e.stopPropagation();
    closeCaddyPopover(false);
    if (hasTauri() && !IS_OVERLAY) {
      await window.__TAURI__.core.invoke("open_overlay", {
        action: { kind: "settings" },
      }).catch(() => {});
    } else {
      toggleSettingsPanel(true);
    }
  });

  settingsPanelEl.addEventListener("click", (e) => {
    if (e.target === settingsPanelEl) {
      toggleSettingsPanel(false);
      maybeAutoReturnToWallpaper();
    }
  });

  // Tutup popover Kotak Alat jika user klik area transparan di luar
  document.addEventListener("pointerdown", (e) => {
    if (!caddyPopoverEl.classList.contains("hidden") && !e.target.closest("#caddy-popover, .card--caddy")) {
      closeCaddyPopover(true);
    }
  });

  // Wire trash modal events
  trashCloseBtn.addEventListener("click", closeTrashModal);
  trashEmptyAllBtn.addEventListener("click", emptyTrash);
  trashBackdropEl.addEventListener("click", (e) => {
    if (e.target === trashBackdropEl) closeTrashModal();
  });
  settingsCloseBtn.addEventListener("click", () => {
    toggleSettingsPanel(false);
    maybeAutoReturnToWallpaper();
  });
  btnPinWallpaper.addEventListener("click", async () => {
    if (!hasTauri()) return;
    if (IS_OVERLAY) {
      closeCaddyPopover(false);
      await window.__TAURI__.core.invoke("close_overlay").catch(() => {});
    }
  });

  let lastLayoutW = 0;
  let lastLayoutH = 0;

  function applyBoardModeUI(mode) {
    const isWallpaper = mode === "wallpaper";
    document.body.classList.toggle("wallpaper-mode", isWallpaper);
    btnPinWallpaper.classList.toggle("hidden", !hasTauri() || isWallpaper);
    if (isWallpaper) {
      closeCaddyPopover(false);
      toggleSettingsPanel(false);
      closeModal();
    }
    // Hanya re-render jika ukuran viewport benar-benar berubah (mencegah flash/glitch saat toggle mode!)
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w !== lastLayoutW || h !== lastLayoutH) {
      lastLayoutW = w;
      lastLayoutH = h;
      updateGridMetrics();
      resetAllRopeStates();
      renderBoard(false);
    } else if (isWallpaper) {
      syncInteractiveRects();
    }
  }

  gridPresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyGridChange(Number(btn.dataset.cols), Number(btn.dataset.rows));
    });
  });
  inputColsEl.addEventListener("change", () => {
    applyGridChange(Number(inputColsEl.value), Number(inputRowsEl.value));
  });
  inputRowsEl.addEventListener("change", () => {
    applyGridChange(Number(inputColsEl.value), Number(inputRowsEl.value));
  });

  inputBoardMarginEl.addEventListener("input", () => {
    applyBoardMarginChange(Number(inputBoardMarginEl.value));
  });
  boardMarginPresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyBoardMarginChange(Number(btn.dataset.margin));
    });
  });

  wbSizePresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyWhiteboardSizeChange(Number(btn.dataset.w), Number(btn.dataset.h));
    });
  });
  inputWbWEl.addEventListener("change", () => {
    applyWhiteboardSizeChange(Number(inputWbWEl.value), Number(inputWbHEl.value));
  });
  inputWbHEl.addEventListener("change", () => {
    applyWhiteboardSizeChange(Number(inputWbWEl.value), Number(inputWbHEl.value));
  });

  inputNoteSizeEl.addEventListener("input", () => {
    applyNoteSizeChange(Number(inputNoteSizeEl.value));
  });
  noteSizePresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyNoteSizeChange(Number(btn.dataset.size));
    });
  });

  if (inputJournalRandomEl) {
    inputJournalRandomEl.addEventListener("change", () => {
      applyJournalHeightSettings({ journalRandomHeight: inputJournalRandomEl.checked });
    });
    inputJournalMinHEl.addEventListener("input", () => {
      applyJournalHeightSettings({ journalMinHeight: Number(inputJournalMinHEl.value) });
    });
    inputJournalMaxHEl.addEventListener("input", () => {
      applyJournalHeightSettings({ journalMaxHeight: Number(inputJournalMaxHEl.value) });
    });
    inputJournalUniformHEl.addEventListener("input", () => {
      applyJournalHeightSettings({ journalUniformHeight: Number(inputJournalUniformHEl.value) });
    });
    journalUniformPresetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        applyJournalHeightSettings({ journalUniformHeight: Number(btn.dataset.jh) });
      });
    });
  }

  // Wire modal events
  modalCloseBtn.addEventListener("click", closeModal);
  modalCancelBtn.addEventListener("click", closeModal);
  modalBackdropEl.addEventListener("click", (e) => {
    if (e.target === modalBackdropEl) closeModal();
  });
  itemFormEl.addEventListener("submit", handleFormSubmit);
  swatchButtons.forEach((btn) => {
    btn.addEventListener("click", () => selectSwatch(btn.dataset.color));
  });

  itemTextEl.addEventListener("keydown", (e) => {
    const singleLineModes = ["create-whiteboard", "edit-whiteboard", "edit-task", "add-task"];
    if (e.key === "Enter" && modalState && (singleLineModes.includes(modalState.mode) || e.ctrlKey)) {
      e.preventDefault();
      itemFormEl.requestSubmit();
    }
  });

  // Rich-text toolbar untuk Sticky Notes
  noteFmtButtons.forEach((btn) => {
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault(); // jaga seleksi teks tetap aktif di contenteditable
    });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      const cmd = btn.dataset.cmd;
      noteEditorEl.focus();
      document.execCommand(cmd, false, null);
      updateNoteToolbarState();
    });
  });

  noteEditorEl.addEventListener("keyup", updateNoteToolbarState);
  noteEditorEl.addEventListener("mouseup", updateNoteToolbarState);
  noteEditorEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      itemFormEl.requestSubmit();
    }
  });

  taskDueClearBtn.addEventListener("click", () => {
    taskDueInputEl.value = "";
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (livingNotchHubEl && livingNotchHubEl.classList.contains("is-expanded")) {
        closeLivingNotchHub(true);
      } else if (floatingAlertWrapEl && !floatingAlertWrapEl.classList.contains("hidden")) {
        closeFloatingAlertPopup();
      } else if (wbInlineAddBackdropEl && !wbInlineAddBackdropEl.classList.contains("hidden")) {
        closeInlineAddTask();
      } else if (guideBackdropEl && !guideBackdropEl.classList.contains("hidden")) {
        closeQuickGuideModal();
      } else if (!modalBackdropEl.classList.contains("hidden")) {
        closeModal();
      } else if (!dockScBackdropEl.classList.contains("hidden")) {
        closeDockShortcutModal();
      } else if (!vaultBackdropEl.classList.contains("hidden")) {
        closeVaultModal();
      } else if (!decorGalleryBackdropEl.classList.contains("hidden")) {
        closeDecorGallery();
      } else if (polaroidBackdropEl && !polaroidBackdropEl.classList.contains("hidden")) {
        closePolaroidModal();
      } else if (clockBackdropEl && !clockBackdropEl.classList.contains("hidden")) {
        closeClockModal();
      } else if (!journalCreateBackdropEl.classList.contains("hidden")) {
        closeCreateJournalModal();
      } else if (!journalLockBackdropEl.classList.contains("hidden")) {
        closeJournalLockModal();
      } else if (!journalReaderBackdropEl.classList.contains("hidden")) {
        closeJournalReader();
      } else if (!trashBackdropEl.classList.contains("hidden")) {
        closeTrashModal();
      } else if (!caddyPopoverEl.classList.contains("hidden")) {
        closeCaddyPopover(true);
      } else if (!settingsPanelEl.classList.contains("hidden")) {
        toggleSettingsPanel(false);
        maybeAutoReturnToWallpaper();
      }
    }
  });

  window.addEventListener("resize", () => {
    updateGridMetrics();
    resetAllRopeStates();
    renderBoard(false);
  });

  async function init() {
    board = await loadBoardData();
    lastLayoutW = window.innerWidth;
    lastLayoutH = window.innerHeight;
    updateGridMetrics();
    if (!IS_OVERLAY) {
      renderBoard(false);
    }
    syncSettingsUI();
    setStatus(hasTauri() ? "Tersimpan" : "Mode Browser");

    if (hasTauri()) {
      try {
        const insets = await window.__TAURI__.core.invoke("get_taskbar_insets");
        if (insets) {
          applyTaskbarInsets(insets);
          updateGridMetrics();
          if (!IS_OVERLAY) {
            resetAllRopeStates();
            renderBoard(false);
          }
        }

        if (!IS_OVERLAY) {
          applyBoardModeUI("wallpaper");
        } else {
          btnPinWallpaper.classList.add("hidden");
        }

        if (window.__TAURI__.event && window.__TAURI__.event.listen) {
          await window.__TAURI__.event.listen("board-synced", (event) => {
            const payload = event.payload;
            if (!payload || payload.source === WINDOW_ROLE || !payload.board) return;
            board = ensureBoardDefaults(payload.board);
            updateGridMetrics();
            syncSettingsUI();
            if (!IS_OVERLAY) {
              resetAllRopeStates();
              renderBoard(false);
              pushLivingNotchIdleState(true);
            } else {
              if (!trashBackdropEl.classList.contains("hidden")) {
                renderTrashModal();
              }
              if (livingNotchBackdropEl && livingNotchBackdropEl.classList.contains("is-idle")) {
                showLivingNotchIdlePill();
              }
            }
          });

          if (IS_OVERLAY) {
            await window.__TAURI__.event.listen("overlay-open-action", (event) => {
              handleOverlayAction(event.payload);
            });
            await window.__TAURI__.event.listen("living-notch-idle", () => {
              showLivingNotchIdlePill();
            });
            await window.__TAURI__.event.listen("living-notch-idle-state", (event) => {
              if (event.payload) {
                applyLivingNotchIdleVisual(event.payload);
              }
            });
            await window.__TAURI__.event.listen("living-notch-enabled", (event) => {
              if (board) {
                if (!board.settings) board.settings = {};
                board.settings.livingNotch = Boolean(event.payload);
                if (!event.payload) board.settings.livingNotchVisibility = "off";
                else if (board.settings.livingNotchVisibility === "off") board.settings.livingNotchVisibility = "auto";
              }
              showLivingNotchIdlePill();
            });
            await window.__TAURI__.event.listen("smtc-changed", (event) => {
              if (event.payload) {
                smtcState = event.payload;
                if (livingNotchBackdropEl && !livingNotchBackdropEl.classList.contains("hidden")) {
                  renderLivingNotchMusic(smtcState);
                }
              }
            });
            showLivingNotchIdlePill();
          } else {
            await window.__TAURI__.event.listen("board-mode-changed", (event) => {
              applyBoardModeUI(event.payload);
            });
            await window.__TAURI__.event.listen("wallpaper-pointer", (event) => {
              if (event.payload) handleWallpaperPointer(event.payload);
            });
            await window.__TAURI__.event.listen("wallpaper-wheel", (event) => {
              if (event.payload) handleWallpaperWheel(event.payload);
            });
            await window.__TAURI__.event.listen("smtc-changed", (event) => {
              if (event.payload) {
                applySmtcState(event.payload);
                pushLivingNotchIdleState();
              }
            });
            window.__TAURI__.core
              .invoke("get_smtc_state")
              .then((st) => {
                if (st) applySmtcState(st);
              })
              .catch(() => {});
            fetchSystemAudioVolume();
            await window.__TAURI__.event.listen("audio-volume-changed", (event) => {
              if (audioVolDragging) return;
              const st = event.payload;
              if (st && typeof st.level === "number") {
                audioVolumeState = { level: st.level, muted: Boolean(st.muted) };
                syncAudioVolumeDOM();
              }
            });
            await window.__TAURI__.event.listen("clock-control-action", (event) => {
              const act = event.payload;
              if (!act) return;
              if (act.kind === "stop") {
                stopClockRinging();
              } else if (act.kind === "snooze") {
                stopClockRinging();
                const mins = Math.max(1, Number(act.minutes) || 5);
                const item = board && (
                  board.items.find((it) => it.id === act.clockId && it.type === "clock")
                  || board.items.find((it) => it.type === "clock")
                );
                if (item) {
                  item.timerEndMs = Date.now() + mins * 60 * 1000;
                  item.timerLabel = `Snooze: ${act.label || "Reminder"}`;
                  saveBoardData();
                  tickFlipClocks();
                  showToast(`💤 Snooze ${mins} menit aktif`);
                }
              } else if (act.kind === "complete-task") {
                const wb = board && board.items.find((it) => it.id === act.boardId && it.type === "whiteboard");
                const t = wb && Array.isArray(wb.tasks) && wb.tasks.find((x) => x.id === act.taskId);
                if (t) {
                  t.done = true;
                  t.doneAt = new Date().toISOString();
                  if (Array.isArray(t.subtasks)) t.subtasks.forEach((s) => { s.done = true; });
                  renderBoard(false);
                  saveBoardData();
                  showToast(`✓ Selesai: ${t.text}`);
                }
              } else if (act.kind === "toggle-subtask") {
                if (act.boardId && act.taskId && act.subId) {
                  toggleWhiteboardSubtask(act.boardId, act.taskId, act.subId);
                }
              } else if (act.kind === "snooze-task") {
                const wb = board && board.items.find((it) => it.id === act.boardId && it.type === "whiteboard");
                const t = wb && Array.isArray(wb.tasks) && wb.tasks.find((x) => x.id === act.taskId);
                if (t) {
                  const mins = Math.max(1, Number(act.minutes) || 5);
                  t.dueAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
                  renderBoard(false);
                  saveBoardData();
                  showToast(`💤 Tenggat ditunda ${mins} menit`);
                }
              } else if (act.kind === "start-timer") {
                const mins = Math.max(1, Number(act.minutes) || 25);
                const clockItem = board && board.items.find((it) => it.type === "clock");
                if (clockItem) {
                  clockItem.timerTotalMs = mins * 60 * 1000;
                  clockItem.timerEndMs = Date.now() + clockItem.timerTotalMs;
                  clockItem.timerLabel = `Fokus ${mins} mnt`;
                  saveBoardData();
                  tickFlipClocks();
                  pushLivingNotchIdleState(true);
                  showToast(`⏱ Timer Fokus ${mins} menit dimulai`);
                } else {
                  showToast("Tambahkan Flip Clock di papan untuk memakai Timer");
                }
              } else if (act.kind === "stop-timer") {
                const clockItem = board && board.items.find((it) => it.type === "clock");
                if (clockItem) {
                  clockItem.timerEndMs = null;
                  clockItem.timerLabel = null;
                  saveBoardData();
                  tickFlipClocks();
                  pushLivingNotchIdleState(true);
                  showToast("⏱ Timer dihentikan");
                }
              }
            });
            await window.__TAURI__.event.listen("request-notch-hub", () => {
              if (!isLivingNotchEnabled()) return;
              const snapshot = buildLivingNotchSnapshot();
              window.__TAURI__.core
                .invoke("open_overlay", { action: { kind: "notch-hub", snapshot } })
                .catch(() => {});
            });
            await window.__TAURI__.event.listen("mailbox-sent-fx", () => {
              triggerMailboxSentFx();
            });
            setInterval(() => {
              tickFlipClocks();
              checkCalendarNoteReminders();
              checkProactiveNotchAlerts();
              pushLivingNotchIdleState();
            }, 1000);
          }

          await window.__TAURI__.event.listen("google-auth-changed", (event) => {
            if (event.payload) {
              googleAuth = event.payload;
              syncGoogleAuthUI();
              if (googleAuth.connected) {
                fetchCalendarMonthEvents(false);
              } else {
                calEvents = [];
                if (!IS_OVERLAY) renderBoard(false);
              }
            }
          });

          await window.__TAURI__.event.listen("vault-toast", (event) => {
            if (event.payload) showToast(String(event.payload));
          });

          await window.__TAURI__.event.listen("update-download-progress", (event) => {
            const p = event.payload;
            if (!p) return;
            if (updateProgressWrapEl) updateProgressWrapEl.classList.remove("hidden");
            const pct = Math.max(0, Math.min(100, Number(p.percent) || 0));
            if (updateProgressPctEl) updateProgressPctEl.textContent = `${pct}%`;
            if (updateProgressFillEl) updateProgressFillEl.style.width = `${pct}%`;
            if (updateProgressLabelEl) {
              updateProgressLabelEl.textContent =
                p.stage === "installing"
                  ? "Memasang pembaruan & memuat ulang..."
                  : "Mengunduh pembaruan...";
            }
          });

          await window.__TAURI__.event.listen("taskbar-insets-changed", (event) => {
            if (event.payload) {
              applyTaskbarInsets(event.payload);
              updateGridMetrics();
              if (!IS_OVERLAY) {
                resetAllRopeStates();
                renderBoard(false);
              }
            }
          });
        }
        if (!IS_OVERLAY) {
          syncInteractiveRects();
          syncLivingNotchSetting();
        }
        await refreshGoogleAuthStatus();
        if (googleAuth.connected && !IS_OVERLAY) {
          fetchCalendarMonthEvents(false);
        }
        // Background sync Google Calendar tiap 5 menit & update warna urgency to-do tiap 1 menit
        if (!IS_OVERLAY) {
          setTimeout(() => checkAppUpdate(true), 5000);
          setTimeout(() => refreshMailboxBoard(true), 8000);
          setInterval(() => {
            refreshMailboxBoard(true);
          }, 10 * 60 * 1000);
          setInterval(() => {
            if (googleAuth.connected) fetchCalendarMonthEvents(false);
          }, 5 * 60 * 1000);
          setInterval(() => {
            refreshWhiteboardTaskUrgencies();
          }, 60 * 1000);
        }
      } catch (err) {
        console.error("Gagal sinkronisasi 2-window:", err);
      }
    }
  }

  init();
})();
