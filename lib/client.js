/**
 * dsh-echarts — Client 端
 *
 * 职责：注册 tool.call.toolview key=render_chart 的图表卡片视图。
 * - preparing / start 阶段：显示轻量占位。
 * - result 阶段：读取 block.args 中的 ECharts option，
 *   动态 import() 宿主 webServer 提供的 ECharts runtime（按需打包的 ESM），
 *   初始化实例渲染图表，按容器 resize 自适应，跟随暗色主题切换。
 *
 * 卡片右侧按钮（与 dsh-mermaid 一致的交互）：图形 / 数据 / 自适应 / 全屏。
 * - 图形：渲染 ECharts 实例（默认）。
 * - 数据：以只读 pre 展示绘制图表所用的源数据（轴类目、series.data、dataset 等）。
 * - 自适应：仅在用户拖拽过高度（或调用方显式传了 height）时出现，点击恢复按内容自动计算。
 * - 全屏：portal 到 body 的固定覆盖层，独立实例渲染同一 option，
 *   支持 Esc 关闭；全屏内同样可切换图形/数据。
 *
 * 非全屏高度不再写死：默认按图表内容估算（类目数、漏斗层数、关系图节点数、
 * 图例条目数等），并在卡片底部提供拖拽条供用户微调；双击拖拽条恢复自适应。
 *
 * 采用 dsh-mermaid 同款「惰性单例 import + 失效重试」runtime 加载模式。
 */
window.__ModuleLoader__.load({
  id: '@kezh/dsh-echarts',
  factory(require) {
    const React = require('react');
    const reactDom = require('react-dom');
    const h = React.createElement;
    // createPortal 缺失时退化为原地渲染（fixed 定位兜底），避免插件整体崩溃。
    const createPortal =
      typeof reactDom?.createPortal === 'function' ? reactDom.createPortal : (node) => node;

    const RUNTIME_PATH = '/dsh-echarts/echarts-runtime.js';
    // 构建时注入的 runtime 指纹（build.mjs 用 esbuild 输出后替换成实际哈希）。
    const RUNTIME_REV = '0f271468f8aa';

    let runtimePromise = null;
    function loadRuntime() {
      if (!runtimePromise) {
        runtimePromise = import(`${RUNTIME_PATH}?rev=${RUNTIME_REV}`)
          .then((m) => m.default || m)
          .catch((err) => {
            // 加载失败：清空单例，允许下次重试（与 dsh-mermaid 一致）。
            runtimePromise = null;
            throw err;
          });
      }
      return runtimePromise;
    }

    function isDark() {
      return typeof document !== 'undefined' && !!document.body?.hasAttribute('data-ds-dark-theme');
    }

    // ── i18n ──────────────────────────────────────────────────────────────────
    // Visible copy goes through the Client locale service (ctx.locale). The
    // dictionary is registered under this plugin's own namespace, so DSH's
    // language preference drives the card, and a language switch repaints the
    // mounted card without a reload.
    const LOCALE_NS = 'dsh-echarts';

    // English is authored here as the safety net: if the locale service is
    // unavailable (older host, standalone test harness) translate() still
    // returns readable copy instead of raw keys.
    const FALLBACK_LABELS = {
      chartView: 'Chart',
      dataView: 'Data',
      chartViewTitle: 'Chart view',
      dataViewTitle: 'Data view',
      viewOptions: 'ECharts chart view options',
      fitHeight: 'Fit height to content',
      fitHeightTitle: 'Restore content-fitted height (currently {height}px)',
      fullscreen: 'Fullscreen',
      fullscreenTitle: 'View in fullscreen',
      fullscreenAria: 'View chart in fullscreen',
      viewerAria: 'ECharts chart fullscreen viewer',
      viewerTitle: 'ECharts chart',
      viewerViewOptions: 'Fullscreen view options',
      closeViewer: 'Close viewer',
      closeViewerTitle: 'Close the fullscreen viewer (Esc)',
      rendering: 'Rendering chart…',
      renderFailed: 'Chart rendering failed: {detail}',
      dataLoading: 'Loading chart data…',
      dataEmpty: 'No displayable data fields found.',
      resizeAria: 'Resize chart height (currently {height}px, double-click to fit content)',
      resizeTitle: 'Drag to resize the chart, double-click to fit content',
    };

    const LOCALE_DICTS = {
      zh: {
        chartView: '图形',
        dataView: '数据',
        chartViewTitle: '图形视图',
        dataViewTitle: '数据视图',
        viewOptions: 'ECharts 图表视图选项',
        fitHeight: '自适应',
        fitHeightTitle: '恢复按内容自适应高度（当前 {height}px）',
        fullscreen: '全屏',
        fullscreenTitle: '全屏查看',
        fullscreenAria: '全屏查看图表',
        viewerAria: 'ECharts 图表全屏查看器',
        viewerTitle: 'ECharts 图表',
        viewerViewOptions: '全屏视图选项',
        closeViewer: '关闭全屏查看器',
        closeViewerTitle: '关闭全屏查看器（Esc）',
        rendering: '图表渲染中…',
        renderFailed: '图表渲染失败：{detail}',
        dataLoading: '图表数据加载中…',
        dataEmpty: '未找到可展示的数据字段。',
        resizeAria: '调整图表高度（当前 {height}px，双击恢复自适应）',
        resizeTitle: '拖动调整图表高度，双击恢复自适应',
      },
      en: {
        chartView: 'Chart',
        dataView: 'Data',
        chartViewTitle: 'Chart view',
        dataViewTitle: 'Data view',
        viewOptions: 'ECharts chart view options',
        fitHeight: 'Fit',
        fitHeightTitle: 'Restore content-fitted height (currently {height}px)',
        fullscreen: 'Fullscreen',
        fullscreenTitle: 'View in fullscreen',
        fullscreenAria: 'View chart in fullscreen',
        viewerAria: 'ECharts chart fullscreen viewer',
        viewerTitle: 'ECharts chart',
        viewerViewOptions: 'Fullscreen view options',
        closeViewer: 'Close viewer',
        closeViewerTitle: 'Close the fullscreen viewer (Esc)',
        rendering: 'Rendering chart…',
        renderFailed: 'Chart rendering failed: {detail}',
        dataLoading: 'Loading chart data…',
        dataEmpty: 'No displayable data fields found.',
        resizeAria: 'Resize chart height (currently {height}px, double-click to fit content)',
        resizeTitle: 'Drag to resize the chart, double-click to fit content',
      },
      ja: {
        chartView: 'グラフ',
        dataView: 'データ',
        chartViewTitle: 'グラフ表示',
        dataViewTitle: 'データ表示',
        viewOptions: 'ECharts グラフ表示オプション',
        fitHeight: '自動調整',
        fitHeightTitle: '内容に合わせた高さに戻す（現在 {height}px）',
        fullscreen: '全画面',
        fullscreenTitle: '全画面で表示',
        fullscreenAria: 'グラフを全画面で表示',
        viewerAria: 'ECharts グラフ全画面ビューア',
        viewerTitle: 'ECharts グラフ',
        viewerViewOptions: '全画面表示オプション',
        closeViewer: 'ビューアを閉じる',
        closeViewerTitle: '全画面ビューアを閉じる（Esc）',
        rendering: 'グラフを描画中…',
        renderFailed: 'グラフの描画に失敗しました：{detail}',
        dataLoading: 'グラフデータを読み込み中…',
        dataEmpty: '表示できるデータ項目が見つかりません。',
        resizeAria: 'グラフの高さを調整（現在 {height}px、ダブルクリックで自動調整）',
        resizeTitle: 'ドラッグでグラフの高さを調整、ダブルクリックで自動調整',
      },
      de: {
        chartView: 'Diagramm',
        dataView: 'Daten',
        chartViewTitle: 'Diagrammansicht',
        dataViewTitle: 'Datenansicht',
        viewOptions: 'ECharts-Diagrammansicht-Optionen',
        fitHeight: 'Anpassen',
        fitHeightTitle: 'Inhaltsgerechte Höhe wiederherstellen (aktuell {height}px)',
        fullscreen: 'Vollbild',
        fullscreenTitle: 'Im Vollbild anzeigen',
        fullscreenAria: 'Diagramm im Vollbild anzeigen',
        viewerAria: 'ECharts-Diagramm-Vollbildbetrachter',
        viewerTitle: 'ECharts-Diagramm',
        viewerViewOptions: 'Vollbildansicht-Optionen',
        closeViewer: 'Betrachter schließen',
        closeViewerTitle: 'Vollbildbetrachter schließen (Esc)',
        rendering: 'Diagramm wird gerendert…',
        renderFailed: 'Diagramm-Rendering fehlgeschlagen: {detail}',
        dataLoading: 'Diagrammdaten werden geladen…',
        dataEmpty: 'Keine darstellbaren Datenfelder gefunden.',
        resizeAria: 'Diagrammhöhe ändern (aktuell {height}px, Doppelklick für automatische Höhe)',
        resizeTitle: 'Ziehen, um die Diagrammhöhe zu ändern; Doppelklick für automatische Höhe',
      },
      es: {
        chartView: 'Gráfico',
        dataView: 'Datos',
        chartViewTitle: 'Vista de gráfico',
        dataViewTitle: 'Vista de datos',
        viewOptions: 'Opciones de vista del gráfico ECharts',
        fitHeight: 'Ajustar',
        fitHeightTitle: 'Restaurar altura ajustada al contenido (actualmente {height}px)',
        fullscreen: 'Pantalla completa',
        fullscreenTitle: 'Ver a pantalla completa',
        fullscreenAria: 'Ver gráfico a pantalla completa',
        viewerAria: 'Visor de gráfico ECharts a pantalla completa',
        viewerTitle: 'Gráfico ECharts',
        viewerViewOptions: 'Opciones de vista a pantalla completa',
        closeViewer: 'Cerrar visor',
        closeViewerTitle: 'Cerrar el visor a pantalla completa (Esc)',
        rendering: 'Representando gráfico…',
        renderFailed: 'Error al representar el gráfico: {detail}',
        dataLoading: 'Cargando datos del gráfico…',
        dataEmpty: 'No se encontraron campos de datos que mostrar.',
        resizeAria: 'Ajustar altura del gráfico (actualmente {height}px, doble clic para ajustar al contenido)',
        resizeTitle: 'Arrastra para cambiar la altura del gráfico; doble clic para ajustar al contenido',
      },
      fr: {
        chartView: 'Graphique',
        dataView: 'Données',
        chartViewTitle: 'Vue graphique',
        dataViewTitle: 'Vue données',
        viewOptions: 'Options d’affichage du graphique ECharts',
        fitHeight: 'Ajuster',
        fitHeightTitle: 'Rétablir la hauteur adaptée au contenu (actuellement {height}px)',
        fullscreen: 'Plein écran',
        fullscreenTitle: 'Afficher en plein écran',
        fullscreenAria: 'Afficher le graphique en plein écran',
        viewerAria: 'Visionneuse plein écran du graphique ECharts',
        viewerTitle: 'Graphique ECharts',
        viewerViewOptions: 'Options de la vue plein écran',
        closeViewer: 'Fermer la visionneuse',
        closeViewerTitle: 'Fermer la visionneuse plein écran (Échap)',
        rendering: 'Rendu du graphique…',
        renderFailed: 'Échec du rendu du graphique : {detail}',
        dataLoading: 'Chargement des données du graphique…',
        dataEmpty: 'Aucun champ de données affichable trouvé.',
        resizeAria: 'Ajuster la hauteur du graphique (actuellement {height}px, double-clic pour ajuster au contenu)',
        resizeTitle: 'Faites glisser pour ajuster la hauteur du graphique, double-clic pour ajuster au contenu',
      },
      ru: {
        chartView: 'Диаграмма',
        dataView: 'Данные',
        chartViewTitle: 'Просмотр диаграммы',
        dataViewTitle: 'Просмотр данных',
        viewOptions: 'Параметры просмотра диаграммы ECharts',
        fitHeight: 'По размеру',
        fitHeightTitle: 'Восстановить высоту по содержимому (сейчас {height}px)',
        fullscreen: 'Полный экран',
        fullscreenTitle: 'Открыть на весь экран',
        fullscreenAria: 'Показать диаграмму на весь экран',
        viewerAria: 'Полноэкранный просмотр диаграммы ECharts',
        viewerTitle: 'Диаграмма ECharts',
        viewerViewOptions: 'Параметры полноэкранного просмотра',
        closeViewer: 'Закрыть просмотр',
        closeViewerTitle: 'Закрыть полноэкранный просмотр (Esc)',
        rendering: 'Отрисовка диаграммы…',
        renderFailed: 'Не удалось отрисовать диаграмму: {detail}',
        dataLoading: 'Загрузка данных диаграммы…',
        dataEmpty: 'Не найдено полей данных для отображения.',
        resizeAria: 'Изменить высоту диаграммы (сейчас {height}px, двойной щелчок — по содержимому)',
        resizeTitle: 'Перетащите, чтобы изменить высоту диаграммы; двойной щелчок — по содержимому',
      },
      pt: {
        chartView: 'Gráfico',
        dataView: 'Dados',
        chartViewTitle: 'Vista de gráfico',
        dataViewTitle: 'Vista de dados',
        viewOptions: 'Opções de visualização do gráfico ECharts',
        fitHeight: 'Ajustar',
        fitHeightTitle: 'Restaurar altura ajustada ao conteúdo (atualmente {height}px)',
        fullscreen: 'Tela cheia',
        fullscreenTitle: 'Ver em tela cheia',
        fullscreenAria: 'Ver gráfico em tela cheia',
        viewerAria: 'Visualizador de gráfico ECharts em tela cheia',
        viewerTitle: 'Gráfico ECharts',
        viewerViewOptions: 'Opções de visualização em tela cheia',
        closeViewer: 'Fechar visualizador',
        closeViewerTitle: 'Fechar o visualizador em tela cheia (Esc)',
        rendering: 'Renderizando gráfico…',
        renderFailed: 'Falha ao renderizar o gráfico: {detail}',
        dataLoading: 'Carregando dados do gráfico…',
        dataEmpty: 'Nenhum campo de dados exibível encontrado.',
        resizeAria: 'Ajustar altura do gráfico (atualmente {height}px, clique duplo para ajustar ao conteúdo)',
        resizeTitle: 'Arraste para ajustar a altura do gráfico; clique duplo para ajustar ao conteúdo',
      },
    };

    // Populated by apply() once the locale service is injected. Reading it at
    // call time (not at factory time) means a card rendered before activation
    // still translates correctly on its next paint.
    let translateImpl = null;

    function translate(key, params) {
      if (translateImpl) {
        const text = translateImpl(key, params);
        // The service returns the key itself when nothing matched; prefer the
        // bundled English over showing a raw key.
        if (typeof text === 'string' && text !== key) return text;
      }
      const template = FALLBACK_LABELS[key] ?? key;
      return interpolate(template, params);
    }

    function interpolate(template, params) {
      if (typeof template !== 'string') return template;
      return template.replace(/\{(\w+)\}/g, (whole, name) =>
        params && Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole,
      );
    }

    // ── 非全屏高度策略 ────────────────────────────────────────────────────────
    // 旧实现把卡片高度写死为 height（默认 320），内容多时（横向条形图类目多、
    // 漏斗层数多、图例多行）必然挤在一起。现在默认按 option 内容估算高度，
    // 用户可用底部拖拽条微调，双击拖拽条 / 点「自适应」恢复自动高度。
    const MIN_HEIGHT = 180;
    const AUTO_HEIGHT_MAX = 1080;
    const MANUAL_HEIGHT_MAX = 1600;

    const clampNum = (n, min, max) => Math.min(max, Math.max(min, n));
    const asList = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
    const firstAxis = (v) => asList(v)[0] || {};
    const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

    function deepClone(v) {
      try {
        return JSON.parse(JSON.stringify(v));
      } catch {
        return v;
      }
    }

    /** 图例条目名去重后的列表（系列名 + legend.data + 饼图数据项名）。 */
    function legendNames(option) {
      if (!option || !option.legend) return [];
      const names = new Set();
      for (const s of asList(option.series)) {
        if (!isPlainObject(s)) continue;
        if (typeof s.name === 'string' && s.name) names.add(s.name);
        if (s.type === 'pie' && Array.isArray(s.data)) {
          for (const d of s.data) {
            const n = isPlainObject(d) ? d.name : d;
            if (typeof n === 'string' && n) names.add(n);
          }
        }
      }
      const legend = firstAxis(option.legend);
      if (isPlainObject(legend) && Array.isArray(legend.data)) {
        for (const d of legend.data) {
          const n = typeof d === 'string' ? d : isPlainObject(d) ? d.name : undefined;
          if (typeof n === 'string' && n) names.add(n);
        }
      }
      return [...names];
    }

    /** 图例条目数：系列名 + legend.data + 饼图数据项名。 */
    function legendItemCount(option) {
      return legendNames(option).length;
    }

    /** 图例占用的纵向高度（按容器宽度折行估算）。竖向图例一项一行。 */
    function legendHeight(option, width) {
      const count = legendItemCount(option);
      if (!count) return 0;
      const legend = firstAxis(option && option.legend);
      if (isPlainObject(legend) && legend.orient === 'vertical') {
        // 竖向图例：每项约 itemHeight(14) + itemGap(8)，再加 padding。
        return count * 22 + 10;
      }
      const perRow = Math.max(2, Math.floor((width - 32) / 108));
      const rows = Math.ceil(count / perRow);
      return rows * 20 + 10;
    }

    /** 竖向图例横向占用的宽度（含图例符号、文字与间距）。 */
    function legendWidth(option) {
      const count = legendItemCount(option);
      if (!count) return 0;
      const legend = firstAxis(option && option.legend);
      if (!isPlainObject(legend)) return 0;
      const symbol = numOr(legend.itemWidth, 25);
      const gap = numOr(legend.itemGap, 10);
      let widest = 0;
      for (const name of legendNames(option)) {
        widest = Math.max(widest, textWidthPx(name, numOr(legend.textStyle?.fontSize, 12)));
      }
      // padding 默认 5，再留 8px 与图形之间的呼吸间距。
      return Math.round(symbol + gap + widest + 5 * 2 + 8);
    }

    const numOr = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

    /** 估算文本宽度：CJK/全角按 1 个字号，ASCII 按 0.55 个字号。 */
    function textWidthPx(text, fontSize) {
      let total = 0;
      for (const ch of String(text)) {
        total += ch.codePointAt(0) > 0x2e7f ? fontSize : fontSize * 0.55;
      }
      return total;
    }

    /**
     * 标题（含副标题）在画布顶部占用的纵向高度。
     * 公式对齐 ECharts TitleView 的排版：top + padding + 正文 + itemGap + 副标题 + padding。
     * 只有模型显式给了 textStyle.width / overflow 时才按折行算——ECharts 默认不折行。
     */
    function titleBandHeight(option, width) {
      const list = asList(option && option.title).filter(isPlainObject);
      if (!list.length) return 0;
      const w = width > 0 ? width : 640;
      let band = 0;
      for (const t of list) {
        if (t.show === false) continue;
        const padRaw = t.padding;
        const pad =
          typeof padRaw === 'number'
            ? padRaw
            : Array.isArray(padRaw) && typeof padRaw[0] === 'number'
              ? padRaw[0]
              : 5; // ECharts title 默认 padding
        const gap = numOr(t.itemGap, 10);
        const top = numOr(t.top, 15); // ECharts title 默认 top
        const textStyle = isPlainObject(t.textStyle) ? t.textStyle : {};
        const subStyle = isPlainObject(t.subtextStyle) ? t.subtextStyle : {};
        const textSize = numOr(textStyle.fontSize, 18);
        const subSize = numOr(subStyle.fontSize, 12);
        const avail = Math.max(80, w - pad * 2 - 8);
        const lineCount = (text, size, style) => {
          if (typeof text !== 'string' || !text) return 0;
          const wrapWidth = numOr(style.width, 0);
          const wraps =
            wrapWidth > 0 ||
            style.overflow === 'break' ||
            style.overflow === 'breakAll' ||
            style.overflow === 'truncate';
          if (!wraps) return 1;
          const per = Math.max(60, Math.min(avail, wrapWidth || avail));
          return Math.max(1, Math.ceil(textWidthPx(text, size) / per));
        };
        const textLines = lineCount(t.text, textSize, textStyle);
        const subLines = lineCount(t.subtext, subSize, subStyle);
        let height = top + pad + textLines * textSize;
        if (subLines) height += gap + subLines * subSize;
        if (textLines || subLines) height += pad;
        band = Math.max(band, height);
      }
      return Math.round(band);
    }

    /**
     * 图例的落点：{ place: 'top' | 'bottom' | 'right' | 'none', top, height, width, moved }。
     * 注意 ECharts 6 的 legend 默认是「贴底」（bottom: 15），不是贴顶：
     * 只有显式 top 才在顶部、显式 bottom 在底部，都没有则按贴底处理；
     * 竖向图例由 right/left 定位，占横向空间而不是纵向留白。
     */
    function legendBox(option, width, titleBand) {
      const legend = firstAxis(option && option.legend);
      if (!isPlainObject(legend) || legend.show === false) {
        return { place: 'none', top: 0, height: 0, width: 0, moved: false };
      }
      const height = legendHeight(option, width);
      if (!height) {
        return { place: 'none', top: 0, height: 0, width: 0, moved: false };
      }
      if (legend.orient === 'vertical') {
        // 竖向图例：贴右（或贴左）竖排，需要给 grid 留出横向空间，纵向不占位。
        return { place: 'right', top: 0, height, width: legendWidth(option), moved: false };
      }
      if (legend.top !== undefined) {
        const declared = numOr(legend.top, 0);
        // 标题/副标题已占满顶部时下移图例，避免文字与图例压在一起（只增不减）。
        // +8 是副标题与图例之间的呼吸间距，和 grid 上方的 topGap 保持一致。
        const top = titleBand > 0 ? Math.max(declared, titleBand + 8) : declared;
        return { place: 'top', top, height, width: 0, moved: top !== declared };
      }
      return { place: 'bottom', top: 0, height, width: 0, moved: false };
    }

    /**
     * 按 option 内容估算非全屏卡片的合适高度。
     * 只做保守估算：宁可略高，也不让内容被压扁。
     */
    function estimateHeight(option, width) {
      const w = width > 0 ? width : 640;
      const series = asList(option.series).filter(isPlainObject);
      const types = new Set(series.map((s) => s.type).filter(Boolean));
      const xAxis = firstAxis(option.xAxis);
      const yAxis = firstAxis(option.yAxis);
      const xCats = Array.isArray(xAxis.data) ? xAxis.data.length : 0;
      const yCats = Array.isArray(yAxis.data) ? yAxis.data.length : 0;
      const horizontalBar =
        types.has('bar') && yAxis.type === 'category' && xAxis.type !== 'category';

      let body;
      if (types.has('funnel')) {
        const layers = series
          .filter((s) => s.type === 'funnel')
          .reduce((max, s) => Math.max(max, Array.isArray(s.data) ? s.data.length : 0), 0);
        // 漏斗每层约 38px，标签才不会与相邻层叠在一起。
        body = clampNum(layers * 38 + 100, 300, 900);
      } else if (horizontalBar) {
        // 横向条形图：每个类目至少 26px 才不糊在一起。
        body = clampNum(yCats * 26 + 96, 260, 960);
      } else if (types.has('heatmap')) {
        body = clampNum((yCats || 8) * 24 + 110, 280, 900);
      } else if (types.has('sankey')) {
        body = 460;
      } else if (types.has('graph')) {
        body = 440;
      } else if (types.has('treemap')) {
        body = 400;
      } else if (types.has('radar')) {
        body = 340;
      } else if (types.has('gauge') && types.size === 1) {
        body = 300;
      } else if (types.has('pie') && types.size === 1) {
        body = 300;
      } else if (types.has('candlestick') || types.has('boxplot')) {
        body = 380;
      } else {
        const bars = series.filter((s) => s.type === 'bar').length;
        const cats = Math.max(xCats, yCats);
        // 类目多时略增高：旋转后的刻度标签需要额外纵向空间。
        let extra = 0;
        if (cats > 8 && bars > 0) extra += 48;
        if (cats > 20) extra += 24;
        body = 300 + extra + Math.max(0, (bars - 1) * 8);
      }

      if (option.dataZoom) body += 12;
      // 标题 + 副标题在图形上方另占一段；图例无论贴顶贴底都吃掉纵向空间，
      // 统一按 legendHeight 追加，保证图形本体不被压缩。
      const band = titleBandHeight(option, w);
      return Math.round(
        clampNum(body + legendHeight(option, w) + band, MIN_HEIGHT, AUTO_HEIGHT_MAX),
      );
    }

    /**
     * 非全屏卡片的「防挤压」微调：只补齐模型没显式声明的字段。
     * - 坐标轴 grid 默认 containLabel，避免长数值 / 长类目被裁切；
     * - 类目过密时自动倾斜 x 轴标签；
     * - 图例条目过多时改为可滚动，避免堆成多行把图挤小。
     */
    function fitOption(option, width) {
      if (!isPlainObject(option)) return option;
      const out = deepClone(option);
      const w = width > 0 ? width : 640;
      const curve = new Set(
        asList(out.series)
          .filter(isPlainObject)
          .map((s) => s.type)
          .filter(Boolean),
      );
      const cartesian = !(
        curve.has('pie') ||
        curve.has('radar') ||
        curve.has('gauge') ||
        curve.has('funnel') ||
        curve.has('sankey') ||
        curve.has('graph') ||
        curve.has('treemap')
      );

      // 1) 顶部留白：标题 + 副标题 + 顶部图例逐层累加，避免三者叠在一起。
      const band = titleBandHeight(out, w);
      const legend = legendBox(out, w, band);
      if (legend.moved) {
        // 模型把 legend.top 写得太小、正好压在副标题上：整体下移（只增不减）。
        const list = asList(out.legend);
        const next = list.map((l, i) =>
          i === 0 && isPlainObject(l) ? { ...l, top: legend.top } : l,
        );
        out.legend = next.length === 1 ? next[0] : next;
      }
      const hasAxis = asList(out.xAxis).length > 0 || asList(out.yAxis).length > 0;
      if (cartesian && hasAxis) {
        let topGap = band > 0 ? band + 8 : 12;
        if (legend.place === 'top') topGap = Math.max(topGap, legend.top + legend.height + 8);
        const bottomGap = legend.place === 'bottom' ? legend.height + 20 : 8;
        const grids = asList(out.grid).filter(isPlainObject);
        if (grids.length === 0) {
          const base = { left: 8, right: 16, top: topGap, bottom: bottomGap, containLabel: true };
          // 竖向图例贴右竖排：grid 右侧要让出图例宽度，否则图例会压在图形上。
          if (legend.place === 'right') base.right = Math.max(base.right, legend.width);
          out.grid = base;
        } else {
          out.grid = grids.map((g) => ({ containLabel: true, ...g }));
          const first = out.grid[0];
          if (out.grid.length === 1) {
            // 显式 grid.top 只保底不上调以外的改写：低于留白需求时才抬高，
            // 否则完全尊重模型声明。
            if (first.top === undefined) first.top = topGap;
            else if (typeof first.top === 'number' && first.top < topGap) first.top = topGap;
            if (first.bottom === undefined) first.bottom = out.dataZoom ? 56 : bottomGap;
            if (legend.place === 'right') {
              if (first.right === undefined) first.right = legend.width;
              else if (typeof first.right === 'number' && first.right < legend.width) {
                first.right = legend.width;
              }
            }
            out.grid = out.grid[0];
          }
        }
      }

      // 2) 类目轴标签过密时倾斜。
      const xAxes = asList(out.xAxis).filter(isPlainObject);
      const xCats = xAxes.reduce(
        (max, a) => Math.max(max, Array.isArray(a.data) ? a.data.length : 0),
        0,
      );
      if (xCats > 0) {
        const slot = w / xCats;
        for (const axis of xAxes) {
          const isCategory = axis.type === 'category' || Array.isArray(axis.data);
          if (!isCategory) continue;
          const label = isPlainObject(axis.axisLabel) ? axis.axisLabel : {};
          if (typeof label.rotate !== 'number' || label.rotate === 0) {
            if (slot < 34) axis.axisLabel = { ...label, rotate: 60 };
            else if (slot < 64) axis.axisLabel = { ...label, rotate: 35 };
            else if (Object.keys(label).length) axis.axisLabel = label;
          }
          if (isPlainObject(axis.axisLabel) && axis.axisLabel.rotate) {
            axis.axisLabel.hideOverlap = true;
          }
        }
      }

      // 3) 图例过多改为滚动。
      if (out.legend) {
        const count = legendItemCount(out);
        const perRow = Math.max(2, Math.floor((w - 32) / 108));
        const list = asList(out.legend);
        const next = list.map((l) => {
          if (!isPlainObject(l)) return l;
          const cfg = { ...l };
          if (cfg.type === undefined && count > perRow * 2) cfg.type = 'scroll';
          if (cfg.itemGap === undefined) cfg.itemGap = 10;
          return cfg;
        });
        out.legend = next.length === 1 ? next[0] : next;
      }

      return out;
    }

    // ── 样式：一次性注入，类名独立于 dsh-mermaid，避免相互覆盖。 ──────────────
    const STYLE_ID = 'dsh-echarts-styles';
    const CSS = `
.dsh-echarts-card{position:relative;margin:8px 0 10px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));border-radius:10px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.06));overflow:hidden}
.dsh-echarts-bar{display:flex;align-items:center;gap:8px;padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,transparent)}
.dsh-echarts-title{margin-right:auto;padding:0 6px;font-size:var(--dsh-content-font-size,13px);font-weight:600;color:var(--dsw-alias-label-secondary,#666)}
.dsh-echarts-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.dsh-echarts-btn{appearance:none;min-width:28px;min-height:28px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.3));background:transparent;color:var(--dsw-alias-label-secondary,#666);border-radius:5px;font:12px/20px inherit;padding:2px 10px;cursor:pointer}
.dsh-echarts-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
.dsh-echarts-btn:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill,#4c6ef5);outline-offset:2px}
.dsh-echarts-btn[aria-pressed='true']{border-color:var(--dsw-alias-button-primary-fill,#4c6ef5);color:var(--dsw-alias-button-primary-fill,#4c6ef5);background:var(--dsw-alias-interactive-bg-active,rgba(76,110,245,.12))}
.dsh-echarts-btn:disabled{opacity:.45;cursor:not-allowed}
.dsh-echarts-btn:disabled:hover{background:transparent}
/* 上下留出呼吸空间：卡片顶栏与画布（标题/副标题/图例）不再贴边。
   content-box 是关键：padding 加在 autoHeight 之外，画布仍拿到 estimateHeight
   算出的完整高度，不会因为留白把图形压扁。 */
.dsh-echarts-body{position:relative;box-sizing:content-box;padding:6px 0 2px}
.dsh-echarts-chart{width:100%;height:100%;min-height:120px}
/* 底部拖拽条：非全屏时按需微调可视高度（双击恢复自适应）。 */
.dsh-echarts-resizer{display:flex;align-items:center;justify-content:center;height:12px;cursor:ns-resize;touch-action:none;background:transparent;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18))}
.dsh-echarts-resizer::before{content:'';width:40px;height:3px;border-radius:2px;background:var(--dsw-alias-border-l1,rgba(127,127,127,.5));transition:background .12s ease}
.dsh-echarts-resizer:hover::before,.dsh-echarts-resizer[data-dragging='true']::before{background:var(--dsw-alias-button-primary-fill,#4c6ef5)}
.dsh-echarts-resizer:focus-visible{outline:2px solid var(--dsw-alias-button-primary-fill,#4c6ef5);outline-offset:-2px}
.dsh-echarts-notice[data-state='info']{color:var(--dsw-alias-label-tertiary,#8a8f98)}
/* 数据视图必须用 display:none 隐藏图表：ECharts 会给容器写入内联 position:relative，
   基于 position 的覆盖会被内联样式顶掉，容器仍占位并把 pre 挤出卡片。 */
.dsh-echarts-card[data-view='data'] .dsh-echarts-chart{display:none}
.dsh-echarts-data{margin:0;width:100%;height:100%;box-sizing:border-box;padding:12px 14px;overflow:auto;font:var(--dsl-code-block-content-font,12px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);color:var(--dsw-alias-label-primary,#333);white-space:pre;tab-size:4;background:transparent}
.dsh-echarts-notice{padding:8px 12px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#888)}.dsh-echarts-notice[data-state='error']{color:var(--dsw-alias-label-danger,#d64545)}
.dsh-echarts-viewer{position:fixed;z-index:2147483000;inset:0;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#222);outline:none}
html[data-windows-titlebar]:not([data-fullscreen]) .dsh-echarts-viewer{padding-top:var(--dsh-windows-titlebar-height,40px)}
.dsh-echarts-viewer-bar{display:flex;align-items:center;gap:8px;min-height:48px;padding:6px 12px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.25));background:var(--dsw-alias-bg-layer-1,transparent)}
.dsh-echarts-viewer-title{margin-right:auto;padding:0 6px;font-size:var(--dsh-content-font-size,13px);font-weight:600;color:var(--dsw-alias-label-secondary,#666)}
.dsh-echarts-viewer-body{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}
.dsh-echarts-viewer-chart{flex:1;min-height:0}
.dsh-echarts-viewer[data-view='data'] .dsh-echarts-viewer-chart{display:none}
.dsh-echarts-viewer-body .dsh-echarts-data{flex:1;min-height:0}
@media (prefers-reduced-motion:reduce){.dsh-echarts-card *,.dsh-echarts-viewer *{animation:none!important;transition:none!important}}
`;

    function useStyles() {
      React.useEffect(() => {
        if (typeof document === 'undefined' || !document.head) return;
        const existing = document.getElementById(STYLE_ID);
        if (existing) {
          // HMR 重载后样式可能更新：同 id 也同步内容，避免旧样式残留。
          if (existing.textContent !== CSS) existing.textContent = CSS;
          return;
        }
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = CSS;
        document.head.appendChild(style);
      }, []);
    }

    /**
     * 提取「用于绘制图表」的源数据（轴类目、dataset、series.data 等），
     * 用于「数据」视图；返回 null 表示 option 中没有可展示的数据字段。
     */
    function extractChartData(option) {
      if (!option || typeof option !== 'object') return null;
      const out = {};

      const axisData = (axis) => {
        if (axis === undefined || axis === null) return undefined;
        const list = Array.isArray(axis) ? axis : [axis];
        const values = list
          .map((a) => (a && typeof a === 'object' ? a.data : undefined))
          .filter((v) => v !== undefined);
        return values.length ? values : undefined;
      };

      const x = axisData(option.xAxis);
      if (x) out.xAxis = x;
      const y = axisData(option.yAxis);
      if (y) out.yAxis = y;

      if (option.dataset !== undefined) {
        const list = Array.isArray(option.dataset) ? option.dataset : [option.dataset];
        out.dataset = list.map((d) =>
          d && typeof d === 'object' ? { source: d.source, dimensions: d.dimensions } : d,
        );
      }

      if (Array.isArray(option.series)) {
        out.series = option.series.map((s) => {
          if (!s || typeof s !== 'object') return s;
          const item = { type: s.type };
          if (s.name !== undefined) item.name = s.name;
          if (s.data !== undefined) item.data = s.data;
          return item;
        });
      }

      if (option.radar && typeof option.radar === 'object' && option.radar.indicator !== undefined) {
        out.radar = option.radar.indicator;
      }
      if (option.graph && typeof option.graph === 'object') {
        if (option.graph.nodes !== undefined) out.nodes = option.graph.nodes;
        if (option.graph.links !== undefined) out.links = option.graph.links;
        if (option.graph.edges !== undefined) out.edges = option.graph.edges;
      }

      const hasData = Object.keys(out).some((key) => {
        const v = out[key];
        return Array.isArray(v) ? v.length > 0 : v !== undefined;
      });
      return hasData ? out : null;
    }

    /**
     * 把一个 ECharts 实例挂到容器上；enabled=false 或 option 未就绪时不初始化（保持容器空）。
     * 容器内不得放置 React 管理的子节点：ECharts 初始化时会清空 innerHTML。
     *
     * 注意：高度不在依赖里。拖拽改高度只触发容器尺寸变化，交给 ResizeObserver
     * 调 chart.resize()，避免每次拖动都 dispose 重建实例（会闪白 + 丢动画）。
     */
    function useEChart(enabled, option, dark) {
      const containerRef = React.useRef(null);
      const chartRef = React.useRef(null);
      const [status, setStatus] = React.useState('loading'); // loading | idle | error
      const [detail, setDetail] = React.useState('');

      React.useEffect(() => {
        const el = containerRef.current;
        if (!enabled || !el || !option || typeof option !== 'object') return undefined;

        let disposed = false;
        let chart = null;
        let ro = null;
        setStatus('loading');
        setDetail('');

        (async () => {
          try {
            const render = await loadRuntime();
            if (typeof render !== 'function') {
              throw new Error('ECharts runtime 加载异常（非函数导出）。');
            }
            if (disposed) return;
            chart = render(el, option, { dark });
            chartRef.current = chart;
            setStatus('idle');
            if (typeof ResizeObserver !== 'undefined') {
              ro = new ResizeObserver(() => {
                if (disposed || !chart) return;
                // 数据视图/全屏切换期间容器可能为 0 尺寸，跳过以免 ECharts 告警。
                if (!el.clientWidth || !el.clientHeight) return;
                try {
                  chart.resize();
                } catch {
                  /* 忽略 resize 竞态 */
                }
              });
              ro.observe(el);
            }
          } catch (err) {
            if (disposed) return;
            setStatus('error');
            setDetail(err?.message || String(err));
          }
        })();

        return () => {
          disposed = true;
          chartRef.current = null;
          if (ro) ro.disconnect();
          if (chart) {
            try {
              chart.dispose();
            } catch {
              /* dispose 竞态可忽略 */
            }
            chart = null;
          }
        };
      }, [enabled, option, dark]);

      return { containerRef, chartRef, status, detail };
    }

    // ── locale subscription ───────────────────────────────────────────────────
    // The bound translate function reads the active locale at call time, but a
    // mounted card only repaints when React re-renders it. Subscribing to the
    // locale revision gives the card a cheap dependency that flips on a
    // language switch, so visible copy updates without a page reload.
    let localeSubscribe = null;

    function useLocaleRevision() {
      const [revision, setRevision] = React.useState(0);
      React.useEffect(() => {
        if (!localeSubscribe) return undefined;
        return localeSubscribe(() => setRevision((n) => n + 1));
      }, []);
      return revision;
    }

    function ChartCard({ block }) {
      useStyles();
      // Re-render on a language switch; translate() reads the locale itself.
      const revision = useLocaleRevision();

      // result 阶段 = block 有 kind 字段（ToolResultNode），无 phase 字段；
      // preparing / start 阶段才有 phase 字段。
      const isResult = !!block && 'kind' in block; // eslint-disable-line no-prototype-builtins

      const [view, setView] = React.useState('chart'); // chart | data
      const [fullscreen, setFullscreen] = React.useState(false);
      // option 提到 state：渲染期读 block.args 可能拿不到值（曾导致数据视图空白），
      // 统一在 effect 中读取并缓存，图表与数据视图共用同一份数据。
      const [option, setOption] = React.useState(() => {
        try {
          return block?.args?.value?.('option') ?? null;
        } catch {
          return null;
        }
      });
      // manualHeight=null 表示「按内容自适应」。仅当调用方显式传了 height，
      // 或用户拖拽过拖拽条时才进入手动模式。
      const [manualHeight, setManualHeight] = React.useState(() => {
        try {
          const raw = block?.args?.value?.('height');
          if (typeof raw === 'number' && Number.isFinite(raw)) {
            return Math.round(clampNum(raw, MIN_HEIGHT, MANUAL_HEIGHT_MAX));
          }
          return null;
        } catch {
          return null;
        }
      });
      const [width, setWidth] = React.useState(0);
      const [dragging, setDragging] = React.useState(false);
      const [dark, setDark] = React.useState(isDark());
      const viewerRef = React.useRef(null);
      const bodyRef = React.useRef(null);

      // 解析显式 height 参数（execute 已钳制范围，此处再次防御）。
      React.useEffect(() => {
        let raw;
        try {
          raw = block?.args?.value?.('height');
        } catch {
          raw = undefined;
        }
        setManualHeight(
          typeof raw === 'number' && Number.isFinite(raw)
            ? Math.round(clampNum(raw, MIN_HEIGHT, MANUAL_HEIGHT_MAX))
            : null,
        );
      }, [block]);

      // 同步 option 到 state（读取失败时保留 null，由视图给出明确提示）。
      React.useEffect(() => {
        let next = null;
        try {
          next = block?.args?.value?.('option') ?? null;
        } catch {
          next = null;
        }
        setOption((prev) => (prev === next ? prev : next));
      }, [block]);

      // 跟随 body[data-ds-dark-theme] 切换，驱动图表重建。
      React.useEffect(() => {
        if (typeof document === 'undefined' || !document.body) return;
        const mo = new MutationObserver(() => setDark(isDark()));
        mo.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
        return () => mo.disconnect();
      }, []);

      // 测量卡片可用宽度：高度估算、标签倾斜、图例折行都依赖它。
      React.useEffect(() => {
        const el = bodyRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const apply = () => setWidth((prev) => (prev === el.clientWidth ? prev : el.clientWidth));
        apply();
        const ro = new ResizeObserver(apply);
        ro.observe(el);
        return () => ro.disconnect();
      }, []);

      // 宽度按 64px 分档后再喂给 fitOption：既跟随布局变化，又避免拖拽/滚动
      // 引起的每像素级 option 重建（option 变化会 dispose 重绘整张图）。
      const widthBucket = Math.round(width / 64) * 64 || 640;

      // 防挤压微调（不含模型显式声明的字段覆盖）。
      const fitted = React.useMemo(() => {
        if (!option) return option;
        try {
          return fitOption(option, widthBucket);
        } catch {
          return option;
        }
      }, [option, widthBucket]);

      const autoHeight = React.useMemo(() => {
        if (!option) return MIN_HEIGHT + 120;
        try {
          return estimateHeight(option, widthBucket);
        } catch {
          return 320;
        }
      }, [option, widthBucket]);

      const height = manualHeight ?? autoHeight;
      const isAuto = manualHeight === null;

      // 卡片内主图：数据视图只隐藏不卸载，切回图形后 resize 恢复尺寸。
      const main = useEChart(isResult, fitted, dark);
      // 全屏图：仅全屏打开时初始化；全屏内切数据只隐藏，关闭全屏时销毁。
      const full = useEChart(isResult && fullscreen, fitted, dark);

      // 拖拽底部横条调整高度；双击（或点「自适应」）回到内容自适应。
      const beginResize = (event) => {
        if (!isResult || event.button !== undefined && event.button !== 0) return;
        const startY = event.clientY;
        const startHeight = bodyRef.current?.clientHeight || height;
        let latest = startHeight;
        setDragging(true);
        const onMove = (e) => {
          const next = Math.round(
            clampNum(startHeight + (e.clientY - startY), MIN_HEIGHT, MANUAL_HEIGHT_MAX),
          );
          if (next !== latest) {
            latest = next;
            setManualHeight(next);
          }
        };
        const onUp = () => {
          setDragging(false);
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        event.preventDefault();
      };

      React.useEffect(() => {
        if (view !== 'chart' || !fullscreen) return undefined;
        const chart = full.chartRef.current;
        if (!chart) return undefined;
        const id = requestAnimationFrame(() => {
          try {
            chart.resize();
          } catch {
            /* 忽略竞态 */
          }
        });
        return () => cancelAnimationFrame(id);
      }, [view, fullscreen]);

      // 全屏：锁定 body 滚动 + Esc 关闭 + 初始聚焦。
      React.useEffect(() => {
        if (!fullscreen || typeof document === 'undefined') return undefined;
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setFullscreen(false);
          }
        };
        window.addEventListener('keydown', onKeyDown, true);
        viewerRef.current?.focus?.();
        return () => {
          window.removeEventListener('keydown', onKeyDown, true);
          document.body.style.overflow = previous;
        };
      }, [fullscreen]);

      // 卡片内切回图形视图时恢复尺寸（隐藏期间未 resize）。
      React.useEffect(() => {
        if (view !== 'chart') return undefined;
        const chart = main.chartRef.current;
        if (!chart) return undefined;
        const id = requestAnimationFrame(() => {
          try {
            chart.resize();
          } catch {
            /* 忽略竞态 */
          }
        });
        return () => cancelAnimationFrame(id);
      }, [view]);

      // 「数据」视图：只展示绘制图表所用的源数据，而非完整 option。
      const dataText = React.useMemo(() => {
        if (!option) return '';
        try {
          const data = extractChartData(option);
          return data === null ? '' : JSON.stringify(data, null, 2);
        } catch {
          return '';
        }
      }, [option]);
      const dataBody = dataText || translate(option ? 'dataEmpty' : 'dataLoading');

      const notice = React.useMemo(() => {
        if (!isResult) return { state: 'loading', text: translate('rendering') };
        if (main.status === 'error')
          return { state: 'error', text: translate('renderFailed', { detail: main.detail }) };
        if (main.status === 'loading') return { state: 'loading', text: translate('rendering') };
        return null;
      }, [isResult, main.status, main.detail, revision]);

      const viewButton = (key, label) =>
        h(
          'button',
          {
            key,
            type: 'button',
            className: 'dsh-echarts-btn',
            'aria-pressed': view === key,
            title: translate(key === 'chart' ? 'chartViewTitle' : 'dataViewTitle'),
            onClick: () => setView(key),
          },
          label,
        );

      // 「自适应」只在手动高度生效时出现，避免默认状态下多一个无意义按钮。
      const autoButton = !isAuto
        ? h(
            'button',
            {
              key: 'auto',
              type: 'button',
              className: 'dsh-echarts-btn',
              title: translate('fitHeightTitle', { height }),
              'aria-label': translate('fitHeight'),
              onClick: () => setManualHeight(null),
            },
            translate('fitHeight'),
          )
        : null;

      // 非 result 阶段没有 option，按钮无意义，直接不渲染。
      const actions = isResult
        ? h(
            'div',
            {
              className: 'dsh-echarts-actions',
              role: 'group',
              'aria-label': translate('viewOptions'),
            },
            viewButton('chart', translate('chartView')),
            viewButton('data', translate('dataView')),
            autoButton,
            h(
              'button',
              {
                type: 'button',
                className: 'dsh-echarts-btn',
                title: translate('fullscreenTitle'),
                'aria-label': translate('fullscreenAria'),
                disabled: main.status === 'error',
                onClick: () => setFullscreen(true),
              },
              translate('fullscreen'),
            ),
          )
        : null;

      const viewer =
        fullscreen && isResult
          ? createPortal(
              h(
                'div',
                {
                  ref: viewerRef,
                  className: 'dsh-echarts-viewer',
                  'data-view': view,
                  role: 'dialog',
                  'aria-modal': 'true',
                  'aria-label': translate('viewerAria'),
                  tabIndex: -1,
                },
                h(
                  'div',
                  { className: 'dsh-echarts-viewer-bar' },
                  h('span', { className: 'dsh-echarts-viewer-title' }, translate('viewerTitle')),
                  h(
                    'div',
                    {
                      className: 'dsh-echarts-actions',
                      role: 'group',
                      'aria-label': translate('viewerViewOptions'),
                    },
                    viewButton('chart', translate('chartView')),
                    viewButton('data', translate('dataView')),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsh-echarts-btn',
                        title: translate('closeViewerTitle'),
                        'aria-label': translate('closeViewer'),
                        onClick: () => setFullscreen(false),
                      },
                      '✕',
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'dsh-echarts-viewer-body' },
                  h('div', { ref: full.containerRef, className: 'dsh-echarts-viewer-chart' }),
                  view === 'data' ? h('pre', { className: 'dsh-echarts-data' }, dataBody) : null,
                ),
                full.status === 'error'
                  ? h(
                      'div',
                      { className: 'dsh-echarts-notice', 'data-state': 'error' },
                      translate('renderFailed', { detail: full.detail }),
                    )
                  : null,
              ),
              document.body,
            )
          : null;

      return h(
        'div',
        { className: 'dsh-echarts-card', 'data-view': view },
        h(
          'div',
          { className: 'dsh-echarts-bar' },
          h('span', { className: 'dsh-echarts-title' }, translate('viewerTitle')),
          actions,
        ),
        h(
          'div',
          {
            ref: bodyRef,
            className: 'dsh-echarts-body',
            style: { height: `${height}px` },
          },
          // 注意：图表容器内不得放置任何 React 管理的子节点。
          // ECharts/zrender 初始化时会执行 el.innerHTML='' 清空容器，
          // 若容器内有 React 渲染的占位节点，React 重渲染时尝试 removeChild
          // 已不在 DOM 的节点 → NotFoundError → 崩溃 → abdicate 退位。
          h('div', {
            ref: main.containerRef,
            className: 'dsh-echarts-chart',
            'data-testid': 'dsh-echarts-canvas',
          }),
          view === 'data' ? h('pre', { className: 'dsh-echarts-data' }, dataBody) : null,
        ),
        // 底部拖拽条：微调可视高度，双击恢复自适应。
        isResult
          ? h('div', {
              className: 'dsh-echarts-resizer',
              role: 'separator',
              'aria-orientation': 'horizontal',
              'aria-label': `调整图表高度（当前 ${height}px，双击恢复自适应）`,
              'aria-valuenow': height,
              'aria-label': translate('resizeAria', { height }),
              'aria-valuemin': MIN_HEIGHT,
              'aria-valuemax': MANUAL_HEIGHT_MAX,
              tabIndex: 0,
              'data-dragging': dragging ? 'true' : 'false',
              'data-testid': 'dsh-echarts-resizer',
              title: translate('resizeTitle'),
              onPointerDown: beginResize,
              onDoubleClick: () => setManualHeight(null),
              onKeyDown: (e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  const step = e.key === 'ArrowUp' ? -24 : 24;
                  setManualHeight((prev) =>
                    Math.round(clampNum((prev ?? height) + step, MIN_HEIGHT, MANUAL_HEIGHT_MAX)),
                  );
                } else if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setManualHeight(null);
                }
              },
            })
          : null,
        notice
          ? h('div', { className: 'dsh-echarts-notice', 'data-state': notice.state }, notice.text)
          : null,
        viewer,
      );
    }

    return {
      inject: ['slots', 'locale'],
      // 仅测试用：scripts/test-layout.mjs / runtime/card-preview.html 复用
      // 同一份高度估算、option 微调与卡片样式。
      __test: {
        estimateHeight,
        fitOption,
        legendItemCount,
        titleBandHeight,
        legendBox,
        MIN_HEIGHT,
        MANUAL_HEIGHT_MAX,
        CSS,
      },
      apply(ctx) {
        // Route visible copy through the Client locale service. Registration
        // lives in ctx.effect so a plugin reload re-registers cleanly, and the
        // namespace is this plugin's own to avoid collisions.
        ctx.effect(() => ctx.locale.register(LOCALE_NS, LOCALE_DICTS), 'locale: chart card copy');
        translateImpl = ctx.locale.bind(LOCALE_NS);
        localeSubscribe = (fn) => ctx.locale.subscribe(fn);
        ctx.effect(
          () => () => {
            translateImpl = null;
            localeSubscribe = null;
          },
          'locale: release chart card bindings',
        );

        ctx.slots.inject(
          'tool.call.toolview',
          () =>
            ctx.slots.register(
              {
                name: 'tool.call.toolview',
                key: 'render_chart',
                locale: 'conversation',
              },
              ChartCard,
            ),
        );
      },
    };
  },
});
