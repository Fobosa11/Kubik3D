import { icon } from './icons.js';
import { fmt, nextTick, safeFilename } from './core/util.js';

function el(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function confirmDialog(app, title, message, okLabel = 'Продолжить', danger = false) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    app.openModal({
      title,
      content: `<p>${message}</p>`,
      actions: [
        { label: 'Отмена', onClick: () => finish(false) },
        {
          label: okLabel,
          kind: danger ? 'danger' : 'primary',
          onClick: () => finish(true),
        },
      ],
      onClose: () => finish(false),
    });
  });
}

export function showHelpDialog(app) {
  const content = el(`
    <div>
      <h3>Быстрый старт</h3>
      <ul>
        <li>Добавьте фигуру из библиотеки слева — она встанет на рабочую плоскость.</li>
        <li>Перетащите <code>STL</code> или <code>OBJ</code> прямо во вьюпорт, если модель уже есть.</li>
        <li>Чтобы сделать вырез, включите у фигуры тумблер <b>«Отверстие»</b> и нажмите <b>«Объединить»</b> в шапке (<span class="kbd">Ctrl</span> + <span class="kbd">G</span>).</li>
        <li>Кнопка «Объединить» становится активной, когда выбрано два или более объекта. Shift+клик добавляет объект к выделению.</li>
        <li>Нажмите <b>«Грани»</b> в правом верхнем углу вьюпорта (или <span class="kbd">F2</span>), кликните по плоской грани и задайте <b>фаску</b> в инспекторе. Ползунок «Сглаживание» делает кромку округлой, Shift+клик добавляет соседнюю грань.</li>
        <li>В том же инспекторе грани есть <b>«Выдавить»</b> и <b>«Вдавить»</b> — добавление или снятие материала по нормали грани.</li>
        <li>В библиотеке есть шестерня, пружина, корпус, параметрический скетч Extrude/Revolve, звезда и резьба M3–M30. «Ёлочка для шланга» — это бывший «Быстросъём шланга».</li>
        <li>Внизу библиотеки — готовые детали «Шпилька M8», «Гайка M8» и 6 STL-быстросъёмов для шланга. STL-детали встроены и работают офлайн.</li>
        <li>Кнопка <b>«Линейка»</b> (или <span class="kbd">M</span>) измеряет расстояние между двумя точками модели или стола.</li>
        <li>В инспекторе есть ползунок <b>«Прозрачность»</b> для любого объекта.</li>
        <li>Кнопка <b>«Проекты»</b> открывает локальную галерею сохранённых дизайнов с превью, поиском и удалением. Проекты лежат в папке <code>Kubik3D-designs</code> рядом с программой.</li>
        <li><b>Google Диск</b>: в официальной сборке нажмите «Войти через Google» — Client ID уже вшит. Проекты будут доступны на всех устройствах под вашим аккаунтом; другие пользователи видят только свои.</li>
        <li><b>«Сохранить»</b> сохраняет проект в эту галерею, <span class="kbd">Ctrl</span>+<span class="kbd">Shift</span>+<span class="kbd">S</span> — скачивает файл <code>.kubik3d</code>.</li>
        <li>Настройте размеры в инспекторе справа, затем нажмите <b>«Экспорт STL»</b>.</li>
      </ul>

      <h3>Мышь и вьюпорт</h3>
      <table class="shortcut-table">
        <tr><td>ЛКМ по объекту</td><td>выбрать</td></tr>
        <tr><td>Shift / Ctrl + ЛКМ</td><td>добавить к выбору</td></tr>
        <tr><td>ЛКМ по пустому месту + движение</td><td>вращение камеры</td></tr>
        <tr><td>ПКМ / средняя кнопка + движение</td><td>панорама</td></tr>
        <tr><td>Колесо</td><td>масштаб</td></tr>
      </table>

      <h3>Горячие клавиши</h3>
      <table class="shortcut-table">
        <tr><td><span class="kbd">W</span> / <span class="kbd">E</span> / <span class="kbd">R</span></td><td>двигать / вращать / масштаб</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">G</span></td><td>сгруппировать (объединить)</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">Shift</span>+<span class="kbd">G</span></td><td>разгруппировать</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">D</span></td><td>дублировать</td></tr>
        <tr><td><span class="kbd">H</span> / <span class="kbd">D</span></td><td>отверстие / опустить на плоскость</td></tr>
        <tr><td><span class="kbd">F2</span></td><td>режим выбора граней</td></tr>
        <tr><td><span class="kbd">M</span></td><td>линейка: измерить расстояние</td></tr>
        <tr><td><span class="kbd">C</span></td><td>применить фаску к выбранной грани</td></tr>
        <tr><td><span class="kbd">F</span></td><td>вписать всё в вид</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">Z</span> / <span class="kbd">Ctrl</span>+<span class="kbd">Y</span></td><td>отменить / повторить</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">S</span></td><td>сохранить в «Мои проекты»</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">Shift</span>+<span class="kbd">S</span></td><td>скачать файл .kubik3d</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">O</span></td><td>открыть «Мои проекты»</td></tr>
        <tr><td><span class="kbd">Ctrl</span>+<span class="kbd">Shift</span>+<span class="kbd">O</span></td><td>открыть файл .kubik3d</td></tr>
        <tr><td><span class="kbd">Delete</span></td><td>удалить выбранное</td></tr>
      </table>

      <h3>Виды и линейка</h3>
      <ul>
        <li><b>Куб видов</b> справа сверху следует за камерой: все шесть граней, рядом «Изо» и «Орто»; вид снизу выбирается на самом кубе.</li>
        <li><b>Отражение X/Y</b> учитывает поворот и группы; сетка не рисуется поверх полупрозрачных объектов.</li>
        <li><b>Булевы операции:</b> объединение и вычитание всегда дают замкнутое тело, в том числе с отражёнными и повёрнутыми объектами. Центр группы с вырезом считается по оставшейся детали.</li>
        <li><b>Фаска</b> выбирает видимую грань и у отражённых объектов; несколько граней режутся за один проход. При ошибке исходный объект не меняется.</li>
        <li><b>Линейка</b> прилипает к вершинам модели и к сетке; подпись показывает «вершина» или «сетка».</li>
        <li><b>Старые Revolve-проекты</b> открываются даже при профиле, пересекавшем ось: профиль автоматически сдвигается.</li>
        <li><b>Скетч</b>: пресеты и фон — в правой колонке; окно шире, инструменты не обрезаются.</li>
        <li><b>Планшет</b>: панели «Фигуры» и «Инспектор» открываются кнопками-шторками.</li>
      </ul>

      <h3>Google Диск и синхронизация</h3>
      <ul>
        <li>В официальной сборке Client ID уже вшит. Для собственной копии нужен OAuth Client ID из вашего Google Cloud: Drive API, Web OAuth Client с origin <code>https://fobosa11.github.io</code>, scope <code>drive.file</code>.</li>
        <li>Синхронизация доступна в веб-версии по HTTPS; EXE-версия остаётся локальной.</li>
        <li>Доступ к файлам — только у владельца Google-аккаунта: scope <code>drive.file</code>, без общего токена и сервера.</li>
        <li>Конфликты решаются «последняя запись побеждает». Удаления синхронизируются tombstone-маркерами. Undo-история хранится только в текущей сессии.</li>
      </ul>

      <h3>Мои проекты</h3>
      <ul>
        <li>Проекты хранятся локально в папке <code>Kubik3D-designs</code> рядом с EXE (если туда писать нельзя — в <code>Kubik3D-data/designs</code>).</li>
        <li>Каждый дизайн — отдельный <code>.kubik3d</code> и превью <code>.jpg</code>; индекс <code>designs.json</code> можно скопировать вместе с папкой на другой компьютер.</li>
        <li>При изменении сохранённого дизайна он автоматически обновляется через несколько секунд. Кнопка «Сохранить» дополнительно обновляет превью.</li>
      </ul>

      <h3>Про 3D-печать</h3>
      <ul>
        <li>Одна единица сцены равна одному миллиметру; STL экспортируется без преобразования масштаба, ось Z направлена вверх.</li>
        <li>Резьба: метрический профиль ISO 60° (M3–M30) и трубная BSPP 55°. Для печати задайте диаметральный зазор 0,1–0,4 мм.</li>
        <li>В скетчере: сетка 0,01–1 мм с привязкой, 8 пресетов 2D-фигур, фоновая картинка с масштабом, скругления Безье и несколько слоёв с операциями «Объединить/Вычесть/Пересечение/Внешний контур/Внутренний контур».</li>
        <li>Revolve поддерживает один контур; для нескольких слоёв используйте Extrude.</li>
        <li>Фаска сглаживается ползунком (1 — острая, 12 — скругление). Выдавливание и фаска превращают деталь в меш; <span class="kbd">Ctrl</span>+<span class="kbd">Z</span> возвращает параметрическую фигуру.</li>
        <li>Перед экспортом нажмите кнопку-щит в шапке: приложение проверит открытые рёбра и посчитает объём.</li>
        <li>Шаг сетки основной сцены задаётся из пресетов или вручную от 0,1 до 10 мм; в 2D-скетчере — от 0,01 до 1 мм. Точное вращение доступно при активном инструменте «Вращать».</li>
        <li>Тоньше 0,4 мм лучше не делать: большинство сопел не напечатают такую стенку.</li>
      </ul>

      <h3>О программе</h3>
      <p>Кубик3D 2.6.1 — локальный редактор с Google-синхронизацией и планшетным интерфейсом. Он не отправляет модели в интернет: вся геометрия и файлы остаются на этом компьютере. Булевы операции выполняет Manifold (гарантированно замкнутые меши), визуализацию — three.js.</p>
    </div>`);
  app.openModal({
    title: 'Справка и горячие клавиши',
    content,
    width: '640px',
    actions: [{ label: 'Понятно', kind: 'primary' }],
  });
}

export function showExportDialog(app) {
  const hasSelection = app.selected.length > 0;
  const content = el(`
    <div>
      <div class="form-field full" style="margin-bottom:12px">
        <label for="export-name">Имя файла</label>
        <input class="form-input" id="export-name" value="${esc(safeFilename(app.project.name, 'model'))}" maxlength="80" />
      </div>

      <h3>Что экспортировать</h3>
      <div class="radio-list">
        <label class="radio-row">
          <input type="radio" name="export-scope" value="all" checked />
          <span><strong>Всю сцену</strong><small>Все видимые детали в одном STL</small></span>
        </label>
        <label class="radio-row ${hasSelection ? '' : 'disabled'}" style="${hasSelection ? '' : 'opacity:.45'}">
          <input type="radio" name="export-scope" value="selection" ${hasSelection ? '' : 'disabled'} />
          <span><strong>Только выделенное</strong><small>${hasSelection ? `Выбрано объектов: ${app.selected.length}` : 'Сначала выберите объекты'}</small></span>
        </label>
      </div>

      <h3>Формат</h3>
      <div class="radio-list">
        <label class="radio-row">
          <input type="radio" name="export-format" value="binary" checked />
          <span><strong>Бинарный STL</strong><small>Компактный, рекомендуется для слайсеров</small></span>
        </label>
        <label class="radio-row">
          <input type="radio" name="export-format" value="ascii" />
          <span><strong>ASCII STL</strong><small>Текстовый, удобно смотреть вручную</small></span>
        </label>
      </div>

      <p class="form-hint" style="margin-top:14px">Экспорт в миллиметрах, Z вверх. Объекты-отверстия не попадают в файл — они уже вычтены из своих групп.</p>
    </div>`);

  app.openModal({
    title: 'Экспорт STL',
    content,
    width: '560px',
    actions: [
      { label: 'Отмена' },
      {
        label: 'Скачать STL',
        kind: 'primary',
        onClick: () => {
          const scope =
            content.querySelector('input[name="export-scope"]:checked')?.value || 'all';
          const format =
            content.querySelector('input[name="export-format"]:checked')?.value || 'binary';
          const filename =
            content.querySelector('#export-name').value.trim() ||
            safeFilename(app.project.name, 'model');
          return app.exportSTL({ scope, format, filename });
        },
      },
    ],
  });
}

function previewSize(item, scale, yUp) {
  const width = item.size.x;
  const depth = item.size.y;
  const height = item.size.z;
  const values = yUp ? [width, height, depth] : [width, depth, height];
  return values.map((value) => value * scale);
}

export function showImportDialog(app, parsed) {
  const first = parsed[0];
  const content = el(`
    <div>
      <div class="file-list">
        ${parsed
          .map(
            (item, index) => `
          <div class="file-item">
            ${icon('mesh', 18)}
            <div class="file-meta">
              <strong>${esc(item.name)}</strong>
              <small data-file-meta="${index}">${fmt(item.size.x, 1)} × ${fmt(item.size.y, 1)} × ${fmt(item.size.z, 1)} мм · ${fmt(item.triangles, 0)} треуг.</small>
            </div>
          </div>`,
          )
          .join('')}
      </div>

      <div class="form-grid" style="margin-top:14px">
        <div class="form-field">
          <label for="import-scale">Масштаб файла</label>
          <select class="form-select" id="import-scale">
            <option value="1">×1 — размеры уже в мм</option>
            <option value="10">×10 — файл в сантиметрах</option>
            <option value="25.4">×25,4 — файл в дюймах</option>
            <option value="0.1">×0,1 — файл в 0,1 мм</option>
            <option value="1000">×1000 — файл в метрах</option>
          </select>
          <span class="form-hint">Если при импорте модель крошечная или огромная — поменяйте масштаб.</span>
        </div>
        <div class="form-field">
          <label for="import-orientation">Ориентация</label>
          <select class="form-select" id="import-orientation">
            <option value="z" ${first.yUpDefault ? '' : 'selected'}>Z вверх (STL, печать)</option>
            <option value="y" ${first.yUpDefault ? 'selected' : ''}>Y вверх (OBJ, 3D-редакторы)</option>
          </select>
          <span class="form-hint">Для STL обычно Z, для OBJ — Y.</span>
        </div>
      </div>

      <label class="check-row" style="margin-top:14px">
        <input type="checkbox" id="import-fit" checked />
        <span>Поставить модели на рабочую плоскость и вписать в вид</span>
      </label>
      <p class="form-hint" style="margin-top:10px">После импорта модель станет обычным объектом: её можно двигать, масштабировать и использовать как отверстие.</p>
    </div>`);

  const scaleSelect = content.querySelector('#import-scale');
  const orientationSelect = content.querySelector('#import-orientation');

  const refreshSizes = () => {
    const scale = Number(scaleSelect.value) || 1;
    const yUp = orientationSelect.value === 'y';
    parsed.forEach((item, index) => {
      const meta = content.querySelector(`[data-file-meta="${index}"]`);
      if (!meta) return;
      const [x, y, z] = previewSize(item, scale, yUp);
      meta.textContent = `${fmt(x, 1)} × ${fmt(y, 1)} × ${fmt(z, 1)} мм · ${fmt(item.triangles, 0)} треуг.`;
    });
  };
  scaleSelect.addEventListener('change', refreshSizes);
  orientationSelect.addEventListener('change', refreshSizes);

  app.openModal({
    title: parsed.length > 1 ? `Импорт моделей (${parsed.length})` : 'Импорт модели',
    content,
    width: '590px',
    actions: [
      { label: 'Отмена' },
      {
        label: 'Импортировать',
        kind: 'primary',
        onClick: () => {
          const scale = Number(scaleSelect.value) || 1;
          const yUp = orientationSelect.value === 'y';
          return app.performImport(parsed, { scale, yUp });
        },
      },
    ],
  });
}

export function showCheckDialog(app) {
  const selectedOnly = app.selected.length > 0;
  app
    .busy('Проверяю геометрию…', async () => {
      await nextTick();
      return app.inspectScene(selectedOnly);
    })
    .then((result) => {
      if (!result) {
        app.toast('Нет видимых деталей для проверки', 'error');
        return;
      }
      const hasProblems =
        result.openEdges > 0 || result.nonManifoldEdges > 0 || result.degenerateTriangles > 0;
      const level = hasProblems ? 'warn' : 'good';
      const title = hasProblems ? 'Есть замечания' : 'Модель замкнута';
      const subtitle = hasProblems
        ? 'Слайсер справится не со всеми дефектами — проверьте отверстия и импортированные меши.'
        : 'Все рёбра парные, модель готова к слайсингу.';
      const content = el(`
        <div>
          <div class="check-badge ${level}">
            <div class="badge-icon">${icon(hasProblems ? 'warning' : 'check', 19)}</div>
            <div><strong>${title}</strong><small>${subtitle}</small></div>
          </div>
          <div class="modal-stats">
            <div class="modal-stat"><span>Треугольники</span><strong>${new Intl.NumberFormat('ru-RU').format(result.triangles)}</strong></div>
            <div class="modal-stat"><span>Оболочки</span><strong>${result.shells}</strong></div>
            <div class="modal-stat"><span>Объём</span><strong>${fmt(result.volume / 1000, 1)} см³</strong></div>
            <div class="modal-stat"><span>Габариты</span><strong>${fmt(result.size.x, 1)}×${fmt(result.size.y, 1)}×${fmt(result.size.z, 1)}</strong></div>
            <div class="modal-stat"><span>Открытые рёбра</span><strong>${result.openEdges}</strong></div>
            <div class="modal-stat"><span>Немногообразные</span><strong>${result.nonManifoldEdges}</strong></div>
          </div>
          <p><b>Как читать результат.</b> «Открытые рёбра» означают, что поверхность где-то не сшита. У идеально замкнутой детали их ноль. Немногообразные рёбра — это места, где сходятся более двух поверхностей; слайсеры обычно их исправляют, но лучше избегать.</p>
          ${
            result.skipped
              ? '<p class="form-hint">Модель очень большая: проверка рёбер была пропущена ради скорости, объём и габариты посчитаны.</p>'
              : ''
          }
          <p class="form-hint">Проверено объектов: ${result.objects}${selectedOnly ? ' (только выделенные)' : ''}.</p>
        </div>`);
      app.openModal({
        title: 'Проверка модели',
        content,
        width: '600px',
        actions: [{ label: 'Закрыть', kind: 'primary' }],
      });
    })
    .catch((error) => {
      console.error(error);
      app.toast(`Проверка не удалась: ${error.message}`, 'error');
    });
}

export function showSettingsDialog(app) {
  const bed = app.project.bed;
  const content = el(`
    <div>
      <h3>Рабочий стол принтера</h3>
      <div class="form-grid">
        <div class="form-field">
          <label for="bed-x">Ширина X, мм</label>
          <input class="form-input" id="bed-x" type="number" min="20" max="2000" step="1" value="${bed.x}" />
        </div>
        <div class="form-field">
          <label for="bed-y">Глубина Y, мм</label>
          <input class="form-input" id="bed-y" type="number" min="20" max="2000" step="1" value="${bed.y}" />
        </div>
        <div class="form-field">
          <label for="bed-z">Высота Z, мм</label>
          <input class="form-input" id="bed-z" type="number" min="20" max="2000" step="1" value="${bed.z}" />
        </div>
        <div class="form-field">
          <label>Пресеты</label>
          <select class="form-select" id="bed-preset">
            <option value="">Выберите стол…</option>
            <option value="220,220,250">Ender-3 / 220×220×250</option>
            <option value="256,256,256">Bambu Lab / 256×256×256</option>
            <option value="250,210,210">Prusa MK4 / 250×210×220</option>
            <option value="300,300,300">Большой / 300×300×300</option>
          </select>
        </div>
      </div>
      <p class="form-hint" style="margin-top:12px">Стол показывается во вьюпорте. Выход за его пределы не блокирует экспорт, но слайсер может не принять модель.</p>
    </div>`);

  content.querySelector('#bed-preset').addEventListener('change', (event) => {
    const value = event.target.value;
    if (!value) return;
    const [x, y, z] = value.split(',').map(Number);
    content.querySelector('#bed-x').value = x;
    content.querySelector('#bed-y').value = y;
    content.querySelector('#bed-z').value = z;
  });

  app.openModal({
    title: 'Размер стола',
    content,
    width: '560px',
    actions: [
      { label: 'Отмена' },
      {
        label: 'Применить',
        kind: 'primary',
        onClick: () => {
          const x = Math.max(20, Number(content.querySelector('#bed-x').value) || 220);
          const y = Math.max(20, Number(content.querySelector('#bed-y').value) || 220);
          const z = Math.max(20, Number(content.querySelector('#bed-z').value) || 250);
          app.project.bed = { x, y, z };
          app.viewer.updateBed();
          app.commit('Размер стола');
          app.renderStatus();
          app.scheduleAutosave();
        },
      },
    ],
  });
}
