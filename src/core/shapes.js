import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import fontData from '../assets/font-data.js';
import { computeCreaseNormals } from './normals.js';
import { isManifoldReady, unionSolids } from './csg.js';
import {
  roundedContour,
  resolveSketchPolygons,
  polygonsToShapes,
  sketchLayers,
} from './sketch.js';

const font = new Font(fontData);

const SIDES = { key: 'sides', label: 'Граней', kind: 'range', min: 3, max: 128, step: 1 };

export const SHAPE_LIBRARY = [
  {
    kind: 'box',
    name: 'Кубик',
    hint: 'Параллелепипед',
    defaults: { width: 20, depth: 20, height: 20, cornerRadius: 0 },    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      { key: 'cornerRadius', label: 'Скругление', unit: 'мм', min: 0, step: 0.5 },
    ],
  },
  {
    kind: 'cylinder',
    name: 'Цилиндр',
    hint: 'Круглая стойка',
    defaults: { radius: 8, height: 20, sides: 48 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      SIDES,
    ],
  },
  {
    kind: 'sphere',
    name: 'Сфера',
    hint: 'Шар',
    defaults: { radius: 12, segments: 32 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'cone',
    name: 'Конус',
    hint: 'Усечённый конус',
    defaults: { radius: 12, topRadius: 0, height: 25, sides: 48 },
    fields: [
      { key: 'radius', label: 'Нижний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'topRadius', label: 'Верхний радиус', unit: 'мм', min: 0, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      SIDES,
    ],
  },
  {
    kind: 'torus',
    name: 'Тор',
    hint: 'Кольцо-бублик',
    defaults: { radius: 14, tube: 4, radialSegments: 16, tubularSegments: 48 },
    fields: [
      { key: 'radius', label: 'Радиус кольца', unit: 'мм', min: 0.1, step: 1 },
      { key: 'tube', label: 'Толщина', unit: 'мм', min: 0.1, step: 0.5 },
      { key: 'radialSegments', label: 'Сечение', kind: 'range', min: 4, max: 48, step: 1 },
      { key: 'tubularSegments', label: 'Сглаженность', kind: 'range', min: 8, max: 128, step: 4 },
    ],
  },
  {
    kind: 'tube',
    name: 'Труба',
    hint: 'Полый цилиндр',
    defaults: { outerRadius: 12, innerRadius: 8, height: 20, sides: 48 },
    fields: [
      { key: 'outerRadius', label: 'Внешний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'innerRadius', label: 'Внутренний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      SIDES,
    ],
  },
  {
    kind: 'wedge',
    name: 'Клин',
    hint: 'Подставка-горка',
    defaults: { width: 20, depth: 20, height: 15 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
    ],
  },
  {
    kind: 'text',
    name: 'Текст',
    hint: 'Объёмная надпись',
    defaults: { text: 'Кубик', size: 14, depth: 5, curveSegments: 8 },
    fields: [
      { key: 'text', label: 'Надпись', kind: 'text' },
      { key: 'size', label: 'Размер', unit: 'мм', min: 1, step: 1 },
      { key: 'depth', label: 'Толщина', unit: 'мм', min: 0.2, step: 0.5 },
      { key: 'curveSegments', label: 'Сглаженность', kind: 'range', min: 1, max: 24, step: 1 },
    ],
  },
  {
    kind: 'pyramid',
    name: 'Пирамида',
    hint: 'Четырёхгранная',
    group: 'engineering',
    defaults: { width: 20, height: 16 },
    fields: [
      { key: 'width', label: 'Сторона основания', unit: 'мм', min: 0.5, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.5, step: 1 },
    ],
  },
  {
    kind: 'hemisphere',
    name: 'Полусфера',
    hint: 'Купол',
    group: 'engineering',
    defaults: { radius: 12, segments: 32 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'capsule',
    name: 'Капсула',
    hint: 'Цилиндр со сферами',
    group: 'engineering',
    defaults: { radius: 6, length: 20, segments: 24 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 0.5 },
      { key: 'length', label: 'Длина серединки', unit: 'мм', min: 0, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'prism',
    name: 'Призма',
    hint: 'Шестигранник под ключ',
    group: 'engineering',
    defaults: { width: 13, height: 6, sides: 6 },
    fields: [
      { key: 'width', label: 'Размер под ключ', unit: 'мм', min: 0.5, step: 0.5 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 0.5 },
      { key: 'sides', label: 'Граней', kind: 'range', min: 3, max: 12, step: 1 },
    ],
  },
  {
    kind: 'star',
    name: 'Звезда',
    hint: 'Звёздная призма',
    group: 'engineering',
    defaults: { outerRadius: 14, innerRadius: 6, points: 5, height: 8 },
    fields: [
      { key: 'outerRadius', label: 'Внешний радиус', unit: 'мм', min: 0.5, step: 1 },
      { key: 'innerRadius', label: 'Внутренний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'points', label: 'Лучей', kind: 'range', min: 3, max: 16, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
    ],
  },
  {
    kind: 'gear',
    name: 'Шестерня',
    hint: 'Эвольвентная шестерня',
    group: 'engineering',
    defaults: { teeth: 20, module: 1, thickness: 6, bore: 4, pressureAngle: 20 },
    fields: [
      { key: 'teeth', label: 'Число зубьев', kind: 'range', min: 8, max: 100, step: 1 },
      { key: 'module', label: 'Модуль', unit: 'мм', min: 0.2, step: 0.1 },
      { key: 'thickness', label: 'Толщина', unit: 'мм', min: 0.2, step: 0.5 },
      { key: 'bore', label: 'Отверстие', unit: 'мм', min: 0, step: 0.5 },
    ],
  },
  {
    kind: 'spring',
    name: 'Пружина',
    hint: 'Винтовая пружина',
    group: 'engineering',
    defaults: { diameter: 20, wire: 1.2, pitch: 3, turns: 6, segments: 12 },
    fields: [
      { key: 'diameter', label: 'Диаметр витка', unit: 'мм', min: 1, step: 0.5 },
      { key: 'wire', label: 'Толщина сечения', unit: 'мм', min: 0.2, step: 0.1 },
      { key: 'pitch', label: 'Шаг', unit: 'мм', min: 0.5, step: 0.1 },
      { key: 'turns', label: 'Число витков', unit: '', min: 1, step: 0.5 },
      { key: 'segments', label: 'Гладкость сечения', kind: 'range', min: 6, max: 24, step: 2 },
    ],
  },
  {
    kind: 'enclosure',
    name: 'Корпус с крышкой',
    hint: 'Скруглённая коробка и крышка',
    group: 'engineering',
    defaults: { width: 30, depth: 24, height: 18, cornerRadius: 3, wall: 1.5, lidSeparate: false, vents: 0, ventDiameter: 3 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 4, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 4, step: 1 },
      { key: 'height', label: 'Высота корпуса', unit: 'мм', min: 2, step: 1 },
      { key: 'cornerRadius', label: 'Радиус скругления', unit: 'мм', min: 0, step: 0.5 },
      { key: 'wall', label: 'Толщина стенки', unit: 'мм', min: 0.4, step: 0.2 },
      { key: 'lidSeparate', label: 'Отделить крышку в объект', kind: 'checkbox' },
      { key: 'vents', label: 'Рядов вентиляции', kind: 'range', min: 0, max: 6, step: 1 },
      { key: 'ventDiameter', label: 'Диаметр вентиляции', unit: 'мм', min: 1, step: 0.5 },
    ],
  },
  {
    kind: 'sketch',
    name: 'Скетч',
    hint: '2D-профиль: Extrude / Revolve',
    group: 'engineering',
    defaults: { operation: 'extrude', profile: 'rectangle', width: 20, depth: 12, radius: 8, sides: 6, height: 10, angle: 360, axis: 'z', points: '0,0\n20,0\n20,10\n0,10', layers: [], gridStep: 0.5, snapEnabled: true, background: null },
    fields: [
      { key: 'operation', label: 'Операция', kind: 'select', options: [{ value: 'extrude', label: 'Extrude — выдавливание' }, { value: 'revolve', label: 'Revolve — вращение' }] },
      { key: 'profile', label: 'Замкнутый профиль', kind: 'select', options: [{ value: 'rectangle', label: 'Прямоугольник' }, { value: 'circle', label: 'Круг' }, { value: 'polygon', label: 'Правильный многоугольник' }, { value: 'contour', label: 'Контур из отрезков' }, { value: 'layers', label: 'Несколько примитивов' }] },
      { key: 'width', label: 'Ширина профиля', unit: 'мм', min: 0.1, step: 1 },
      { key: 'depth', label: 'Глубина профиля', unit: 'мм', min: 0.1, step: 1 },
      { key: 'radius', label: 'Радиус круга', unit: 'мм', min: 0.1, step: 0.5 },
      { key: 'sides', label: 'Сторон полигона', kind: 'range', min: 3, max: 64, step: 1 },
      { key: 'height', label: 'Высота Extrude', unit: 'мм', min: 0.1, step: 1 },
      { key: 'angle', label: 'Угол Revolve', unit: '°', min: 1, max: 360, step: 1 },
      { key: 'axis', label: 'Ось Revolve', kind: 'select', options: [{ value: 'z', label: 'Z' }, { value: 'x', label: 'X' }] },
      { key: 'points', label: 'Точки контура (X,Y; мм)', kind: 'textarea' },
    ],
  },
  {
    kind: 'roof',
    name: 'Крыша',
    hint: 'Двускатная крыша',
    group: 'engineering',
    defaults: { width: 24, depth: 20, height: 12 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.5, step: 1 },
    ],
  },
  {
    kind: 'roundroof',
    name: 'Круглая крыша',
    hint: 'Полуцилиндр',
    group: 'engineering',
    defaults: { width: 24, depth: 20, segments: 32 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'thread',
    name: 'Резьба',
    hint: 'Метрическая и трубная',
    group: 'engineering',
    defaults: {
      diameter: 8,
      pitch: 1.25,
      length: 20,
      segments: 48,
      family: 'metric',
      fit: 'external',
      clearance: 0.2,
    },
    presets: 'thread',
    fields: [
      {
        key: 'family',
        label: 'Профиль',
        kind: 'select',
        options: [
          { value: 'metric', label: 'Метрическая 60°' },
          { value: 'pipe', label: 'Трубная BSPP 55°' },
        ],
      },
      { key: 'diameter', label: 'Диаметр', unit: 'мм', min: 1, step: 0.5 },
      { key: 'pitch', label: 'Шаг резьбы', unit: 'мм', min: 0.2, step: 0.05 },
      { key: 'length', label: 'Длина', unit: 'мм', min: 1, step: 1 },
      {
        key: 'fit',
        label: 'Тип резьбы',
        kind: 'select',
        options: [
          { value: 'external', label: 'Наружная' },
          { value: 'internal', label: 'Внутренняя' },
        ],
      },
      {
        key: 'clearance',
        label: 'Зазор печати',
        unit: 'мм',
        min: 0.1,
        max: 0.4,
        step: 0.05,
      },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 24, max: 96, step: 8 },
    ],
  },
  {
    kind: 'quickConnect',
    name: 'Ёлочка для шланга',
    hint: 'Штуцер-ёлочка для садового шланга',
    group: 'engineering',
    defaults: { diameter: 12, length: 28, wall: 1.5, barbCount: 3 },
    fields: [
      { key: 'diameter', label: 'Диаметр шланга', unit: 'мм', min: 4, step: 1 },
      { key: 'length', label: 'Длина', unit: 'мм', min: 8, step: 1 },
      { key: 'wall', label: 'Стенка', unit: 'мм', min: 0.6, step: 0.2 },
      { key: 'barbCount', label: 'Зубцов штуцера', kind: 'range', min: 1, max: 6, step: 1 },
    ],
  },
  {
    kind: 'bolt',
    name: 'Болт',
    hint: 'Болт с шестигранной головкой, размер M2–M16',
    group: 'engineering',
    defaults: { preset: 'M4', diameter: 4, length: 20, headHeight: 2.8 },
    fields: [
      { key: 'preset', label: 'Стандарт', kind: 'select', options: ['M2', 'M2.5', 'M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', 'M16'].map((value) => ({ value, label: value })) },
      { key: 'diameter', label: 'Диаметр стержня', unit: 'мм', min: 1, step: 0.5 },
      { key: 'length', label: 'Длина стержня', unit: 'мм', min: 2, step: 1 },
      { key: 'headHeight', label: 'Высота головки', unit: 'мм', min: 1, step: 0.5 },
    ],
  },
  {
    kind: 'jar',
    name: 'Банка',
    hint: 'Полая банка с крышкой',
    group: 'engineering',
    defaults: { radius: 16, height: 32, wall: 1.2, lidSeparate: false },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 4, step: 1 },
      { key: 'height', label: 'Высота банки', unit: 'мм', min: 8, step: 1 },
      { key: 'wall', label: 'Толщина стенки', unit: 'мм', min: 0.6, step: 0.2 },
      { key: 'lidSeparate', label: 'Отделить крышку в объект', kind: 'checkbox' },
    ],
  },
  {
    kind: 'bracket',
    name: 'Крепёжный уголок',
    hint: 'L-образный уголок, отверстия на полках',
    group: 'engineering',
    defaults: { width: 30, height: 30, length: 24, thickness: 3, holeDiameter: 4, holeCount: 2, holeSpacing: 12 },
    fields: [
      { key: 'width', label: 'Ширина полки', unit: 'мм', min: 10, step: 1 },
      { key: 'height', label: 'Высота полки', unit: 'мм', min: 10, step: 1 },
      { key: 'length', label: 'Длина уголка', unit: 'мм', min: 8, step: 1 },
      { key: 'thickness', label: 'Толщина', unit: 'мм', min: 1, step: 0.5 },
      { key: 'holeDiameter', label: 'Диаметр отверстий', unit: 'мм', min: 1, step: 0.5 },
      { key: 'holeCount', label: 'Отверстий на полку', kind: 'range', min: 1, max: 5, step: 1 },
      { key: 'holeSpacing', label: 'Шаг отверстий', unit: 'мм', min: 4, step: 1 },
    ],
  },
  {
    kind: 'flexHinge',
    name: 'Гибкий шарнир',
    hint: 'Пластинчатый шарнир с гибкой зоной',
    group: 'engineering',
    defaults: { width: 28, length: 40, thickness: 1.2, slotWidth: 1, slotCount: 8 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 8, step: 1 },
      { key: 'length', label: 'Длина', unit: 'мм', min: 16, step: 1 },
      { key: 'thickness', label: 'Толщина', unit: 'мм', min: 0.4, step: 0.2 },
      { key: 'slotWidth', label: 'Ширина прорези', unit: 'мм', min: 0.4, step: 0.2 },
      { key: 'slotCount', label: 'Прорезей', kind: 'range', min: 2, max: 16, step: 1 },
    ],
  },
  {
    kind: 'ventilation',
    name: 'Вентиляционная панель',
    hint: 'Панель с настраиваемой решёткой отверстий',
    group: 'engineering',
    defaults: { width: 40, height: 30, thickness: 2, holeDiameter: 3, columns: 6, rows: 4 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 12, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 12, step: 1 },
      { key: 'thickness', label: 'Толщина', unit: 'мм', min: 0.8, step: 0.2 },
      { key: 'holeDiameter', label: 'Диаметр отверстий', unit: 'мм', min: 1, step: 0.5 },
      { key: 'columns', label: 'Колонки', kind: 'range', min: 2, max: 12, step: 1 },
      { key: 'rows', label: 'Ряды', kind: 'range', min: 2, max: 10, step: 1 },
    ],
  },
  {
    kind: 'cableGland',
    name: 'Кабельный ввод',
    hint: 'Полый ввод с прижимной гайкой',
    group: 'engineering',
    defaults: { diameter: 12, length: 16, wall: 1.5 },
    fields: [
      { key: 'diameter', label: 'Внешний диаметр', unit: 'мм', min: 5, step: 1 },
      { key: 'length', label: 'Длина', unit: 'мм', min: 6, step: 1 },
      { key: 'wall', label: 'Толщина стенки', unit: 'мм', min: 0.6, step: 0.2 },
    ],
  },
  {
    kind: 'washer',
    name: 'Шайба',
    hint: 'Плоская шайба с отверстием',
    group: 'engineering',
    defaults: { outerDiameter: 12, innerDiameter: 4.5, thickness: 1.5 },
    fields: [
      { key: 'outerDiameter', label: 'Внешний диаметр', unit: 'мм', min: 3, step: 0.5 },
      { key: 'innerDiameter', label: 'Отверстие', unit: 'мм', min: 1, step: 0.5 },
      { key: 'thickness', label: 'Толщина', unit: 'мм', min: 0.3, step: 0.2 },
    ],
  },
  {
    kind: 'knob',
    name: 'Ручка',
    hint: 'Рифлёная поворотная ручка с отверстием',
    group: 'engineering',
    defaults: { radius: 12, height: 10, bore: 3, ribs: 12 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 3, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 3, step: 1 },
      { key: 'bore', label: 'Отверстие', unit: 'мм', min: 0, step: 0.5 },
      { key: 'ribs', label: 'Рифления', kind: 'range', min: 0, max: 32, step: 2 },
    ],
  },
  {
    kind: 'pipeClamp',
    name: 'Хомут-кольцо',
    hint: 'Кольцевой держатель трубы с заданным зазором',
    group: 'engineering',
    defaults: { pipeDiameter: 16, wall: 3, width: 24 },
    fields: [
      { key: 'pipeDiameter', label: 'Диаметр трубы', unit: 'мм', min: 4, step: 1 },
      { key: 'wall', label: 'Толщина хомута', unit: 'мм', min: 1.2, step: 0.5 },
      { key: 'width', label: 'Ширина', unit: 'мм', min: 8, step: 1 },
    ],
  },
  {
    kind: 'enclosureLid',
    name: 'Крышка корпуса',
    hint: 'Отдельная крышка корпуса РЭА',
    group: 'internal',
    defaults: { width: 30, depth: 24, thickness: 1.5, cornerRadius: 3 },
    fields: [],
  },
  {
    kind: 'jarLid',
    name: 'Крышка банки',
    hint: 'Отдельная крышка банки',
    group: 'internal',
    defaults: { radius: 16, thickness: 2 },
    fields: [],
  },
];

export const THREAD_PRESETS = [
  { group: 'metric', label: 'M2', diameter: 2, pitch: 0.4, family: 'metric' },
  { group: 'metric', label: 'M2.5', diameter: 2.5, pitch: 0.45, family: 'metric' },
  { group: 'metric', label: 'M3', diameter: 3, pitch: 0.5, family: 'metric' },
  { group: 'metric', label: 'M4', diameter: 4, pitch: 0.7, family: 'metric' },
  { group: 'metric', label: 'M5', diameter: 5, pitch: 0.8, family: 'metric' },
  { group: 'metric', label: 'M6', diameter: 6, pitch: 1.0, family: 'metric' },
  { group: 'metric', label: 'M8', diameter: 8, pitch: 1.25, family: 'metric' },
  { group: 'metric', label: 'M10', diameter: 10, pitch: 1.5, family: 'metric' },
  { group: 'metric', label: 'M12', diameter: 12, pitch: 1.75, family: 'metric' },
  { group: 'metric', label: 'M14', diameter: 14, pitch: 2.0, family: 'metric' },
  { group: 'metric', label: 'M16', diameter: 16, pitch: 2.0, family: 'metric' },
  { group: 'metric', label: 'M18', diameter: 18, pitch: 2.5, family: 'metric' },
  { group: 'metric', label: 'M20', diameter: 20, pitch: 2.5, family: 'metric' },
  { group: 'metric', label: 'M22', diameter: 22, pitch: 2.5, family: 'metric' },
  { group: 'metric', label: 'M24', diameter: 24, pitch: 3.0, family: 'metric' },
  { group: 'metric', label: 'M27', diameter: 27, pitch: 3.0, family: 'metric' },
  { group: 'metric', label: 'M30', diameter: 30, pitch: 3.5, family: 'metric' },
  { group: 'pipe', label: 'G1/8"', diameter: 9.728, pitch: 0.907, family: 'pipe' },
  { group: 'pipe', label: 'G1/4"', diameter: 13.157, pitch: 1.337, family: 'pipe' },
  { group: 'pipe', label: 'G3/8"', diameter: 16.662, pitch: 1.337, family: 'pipe' },
  { group: 'pipe', label: 'G1/2"', diameter: 20.955, pitch: 1.814, family: 'pipe' },
  { group: 'pipe', label: 'G3/4"', diameter: 26.441, pitch: 1.814, family: 'pipe' },
  { group: 'pipe', label: 'G1"', diameter: 33.249, pitch: 2.309, family: 'pipe' },
];

export function metricThreadDimensions(diameter, pitch, fit = 'external') {
  const majorDiameter = Number(diameter);
  const threadPitch = Number(pitch);
  if (!Number.isFinite(majorDiameter) || majorDiameter <= 0 ||
      !Number.isFinite(threadPitch) || threadPitch <= 0) {
    throw new RangeError('Диаметр и шаг резьбы должны быть положительными числами');
  }
  const pitchDiameter = majorDiameter - 0.6495190528 * threadPitch;
  const minorDiameter = majorDiameter -
    (fit === 'internal' ? 1.0825317547 : 1.226869) * threadPitch;
  return { majorDiameter, pitchDiameter, minorDiameter, profileAngle: 60 };
}

export const SHAPE_DEFS = Object.fromEntries(SHAPE_LIBRARY.map((d) => [d.kind, d]));

function normalizeGeometry(geometry) {
  for (const name of ['uv', 'uv1', 'uv2', 'color', 'tangent']) {
    if (geometry.attributes[name]) geometry.deleteAttribute(name);
  }
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  geometry.clearGroups();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function num(params, key, fallback, min = 0.001) {
  const value = Number(params[key]);
  return Number.isFinite(value) ? Math.max(min, value) : fallback;
}

function buildBox(p) {
  const width = num(p, 'width', 20);
  const depth = num(p, 'depth', 20);
  const height = num(p, 'height', 20);
  const radius = Math.max(0, Number(p.cornerRadius) || 0);
  if (radius > 0.02) {
    const clamped = Math.min(radius, Math.min(width, depth, height) / 2 - 0.001);
    return new RoundedBoxGeometry(width, depth, height, 4, clamped);
  }
  return new THREE.BoxGeometry(width, depth, height);
}

function buildCylinder(p) {
  const geometry = new THREE.CylinderGeometry(
    num(p, 'radius', 8),
    num(p, 'radius', 8),
    num(p, 'height', 20),
    Math.round(num(p, 'sides', 48, 3)),
    1,
    false,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function buildSphere(p) {
  const segments = Math.round(num(p, 'segments', 32, 3));
  return new THREE.SphereGeometry(
    num(p, 'radius', 12),
    segments,
    Math.max(6, Math.round(segments / 2)),
  );
}

function buildCone(p) {
  const bottom = num(p, 'radius', 12);
  const top = Math.max(0, Number(p.topRadius) || 0);
  const geometry = new THREE.CylinderGeometry(
    Math.min(top, bottom),
    bottom,
    num(p, 'height', 25),
    Math.round(num(p, 'sides', 48, 3)),
    1,
    false,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function buildTorus(p) {
  return new THREE.TorusGeometry(
    num(p, 'radius', 14),
    Math.min(num(p, 'tube', 4), num(p, 'radius', 14) - 0.001),
    Math.round(num(p, 'radialSegments', 16, 3)),
    Math.round(num(p, 'tubularSegments', 48, 3)),
  );
}

function buildTube(p) {
  const outer = num(p, 'outerRadius', 12);
  const inner = Math.min(num(p, 'innerRadius', 8), outer - 0.001);
  const height = num(p, 'height', 20);
  const sides = Math.round(num(p, 'sides', 48, 3));
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: Math.max(16, sides),
    steps: 1,
  });
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

function buildWedge(p) {
  const width = num(p, 'width', 20);
  const depth = num(p, 'depth', 20);
  const height = num(p, 'height', 15);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(-width / 2, height);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

/**
 * Собственная экструзия текста. Встроенный ExtrudeGeometry оставляет
 * несшитые рёбра на стыке крышек и стенок отверстий у букв вроде «О»,
 * а для 3D-печати нужен гарантированно замкнутый меш. Здесь крышки и
 * стенки строятся по одним и тем же точкам контуров.
 */
function buildText(p) {
  const text = String(p.text ?? 'Кубик').slice(0, 120) || ' ';
  const size = num(p, 'size', 14, 0.5);
  const depth = num(p, 'depth', 5, 0.05);
  const curveSegments = Math.round(num(p, 'curveSegments', 8, 1));
  const shapes = font.generateShapes(text, size);
  const positions = [];
  const zTop = depth / 2;
  const zBottom = -depth / 2;

  const dedupe = (points) => {
    const result = [];
    const seen = new Set();
    for (const point of points) {
      const key = `${Math.round(point.x * 100000)},${Math.round(point.y * 100000)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const previous = result[result.length - 1];
      if (previous && previous.distanceToSquared(point) < 1e-12) continue;
      result.push(point);
    }
    if (result.length > 2 && result[result.length - 1].distanceTo(result[0]) < 1e-9) {
      result.pop();
    }
    return result;
  };

  const pushVertex = (point, z) => {
    positions.push(point.x, point.y, z);
  };
  const pushTriangle = (a, b, c, z) => {
    pushVertex(a, z);
    pushVertex(b, z);
    pushVertex(c, z);
  };
  const area2 = (a, b, c) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

  for (const shape of shapes) {
    const extracted = shape.extractPoints(curveSegments);
    const outer = dedupe(extracted.shape);
    const holes = extracted.holes.map(dedupe).filter((points) => points.length >= 3);
    if (outer.length < 3) continue;

    // Для наружного контура — CCW, для отверстий — CW. Так нормали стенок
    // смотрят наружу от материала.
    if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
    for (const hole of holes) {
      if (!THREE.ShapeUtils.isClockWise(hole)) hole.reverse();
    }

    const faces = THREE.ShapeUtils.triangulateShape(outer, holes);
    const allPoints = [...outer, ...holes.flat()];
    const boundary = new Map();
    const pointKey = (index) => {
      const point = allPoints[index];
      return `${Math.round(point.x * 100000)},${Math.round(point.y * 100000)}`;
    };
    const edgeKey = (a, b) => {
      const ka = pointKey(a);
      const kb = pointKey(b);
      return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    };

    for (const face of faces) {
      const a = allPoints[face[0]];
      const b = allPoints[face[1]];
      const c = allPoints[face[2]];
      if (!a || !b || !c) continue;
      if (Math.abs(area2(a, b, c)) < 1e-9) continue;
      const ccw = area2(a, b, c) > 0;
      const top = ccw ? [a, b, c] : [a, c, b];
      const oriented = ccw
        ? [face[0], face[1], face[2]]
        : [face[0], face[2], face[1]];
      pushTriangle(top[0], top[1], top[2], zTop);
      pushTriangle(top[2], top[1], top[0], zBottom);

      // Границы крышки — это и есть контур для стенок. Строим стенки
      // ровно по ним, поэтому стык всегда сшит, даже если триангулятор
      // выбросил коллинеарные точки.
      for (let i = 0; i < 3; i += 1) {
        const ia = oriented[i];
        const ib = oriented[(i + 1) % 3];
        const key = edgeKey(ia, ib);
        const existing = boundary.get(key);
        if (existing) existing.count += 1;
        else boundary.set(key, { a: ia, b: ib, count: 1 });
      }
    }

    for (const edge of boundary.values()) {
      if (edge.count !== 1) continue;
      const a = allPoints[edge.a];
      const b = allPoints[edge.b];
      if (!a || !b) continue;
      positions.push(
        a.x, a.y, zBottom,
        b.x, b.y, zBottom,
        b.x, b.y, zTop,
        a.x, a.y, zBottom,
        b.x, b.y, zTop,
        a.x, a.y, zTop,
      );
    }
  }

  if (!positions.length) {
    return new THREE.BoxGeometry(0.1, 0.1, depth);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const center = new THREE.Vector3();
  geometry.boundingBox.getCenter(center);
  geometry.translate(-center.x, -center.y, 0);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildPyramid(p) {
  const width = num(p, 'width', 20);
  const height = num(p, 'height', 16);
  const radius = width / Math.SQRT2;
  const geometry = new THREE.ConeGeometry(radius, height, 4, 1, false);
  geometry.rotateX(Math.PI / 2);
  geometry.rotateZ(Math.PI / 4);
  return geometry;
}

function buildHemisphere(p) {
  const radius = num(p, 'radius', 12);
  const segments = Math.round(num(p, 'segments', 32, 8));
  const dome = new THREE.SphereGeometry(
    radius,
    segments,
    Math.max(4, Math.round(segments / 2)),
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  );
  dome.rotateX(Math.PI / 2);
  dome.translate(0, 0, -radius / 2);
  const cap = new THREE.CircleGeometry(radius, segments);
  cap.rotateX(Math.PI);
  cap.translate(0, 0, -radius / 2);
  const domeFlat = dome.toNonIndexed();
  const capFlat = cap.toNonIndexed();
  const merged = mergeGeometries([domeFlat, capFlat], false);
  dome.dispose();
  cap.dispose();
  domeFlat.dispose();
  capFlat.dispose();
  return merged || new THREE.SphereGeometry(radius, segments, segments / 2);
}

function buildCapsule(p) {
  const radius = num(p, 'radius', 6);
  const length = Math.max(0, Number(p.length) || 0);
  const segments = Math.round(num(p, 'segments', 24, 8));
  const geometry = new THREE.CapsuleGeometry(
    radius,
    length,
    Math.max(4, Math.round(segments / 3)),
    segments,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function buildPrism(p) {
  const width = num(p, 'width', 13);
  const height = num(p, 'height', 6);
  const sides = Math.max(3, Math.min(12, Math.round(num(p, 'sides', 6, 3))));
  const radius = width / (2 * Math.cos(Math.PI / sides));
  const geometry = new THREE.CylinderGeometry(radius, radius, height, sides, 1, false);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

/**
 * Метрическая резьба: тело вращения с винтовым выступом. Поперечное
 * сечение — окружность с одним треугольным гребнем, который поворачивается
 * вдоль оси по закону z/pitch. Получается замкнутый винт, пригодный для
 * булевых операций и печати.
 */
function buildStar(p) {
  const outer = num(p, 'outerRadius', 14);
  const inner = Math.min(num(p, 'innerRadius', 6), outer - 0.01);
  const points = Math.max(3, Math.min(16, Math.round(num(p, 'points', 5, 3))));
  const height = num(p, 'height', 8);
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

function buildGear(p) {
  const teeth = Math.max(8, Math.min(100, Math.round(num(p, 'teeth', 20, 8))));
  const module = num(p, 'module', 1, 0.2);
  const pitchRadius = teeth * module / 2;
  const rootRadius = Math.max(module * 0.2, pitchRadius - 1.25 * module);
  const outerRadius = pitchRadius + module;
  const pressure = 20 * Math.PI / 180;
  const baseRadius = pitchRadius * Math.cos(pressure);
  const involute = (radius) => {
    const ratio = Math.max(1, radius / baseRadius);
    const angle = Math.sqrt(ratio * ratio - 1);
    return angle - Math.acos(1 / ratio);
  };
  const flankAngle = (radius) =>
    Math.max(0.005, Math.PI / (2 * teeth) - involute(Math.max(baseRadius, radius)) + involute(pitchRadius));
  const outline = [];
  const addPolar = (radius, angle) => outline.push(new THREE.Vector2(radius * Math.cos(angle), radius * Math.sin(angle)));
  const flankSteps = 5;
  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const center = tooth * Math.PI * 2 / teeth;
    addPolar(rootRadius, center - flankAngle(rootRadius));
    for (let i = 0; i <= flankSteps; i += 1) {
      const t = i / flankSteps;
      const radius = Math.max(rootRadius, baseRadius) + (outerRadius - Math.max(rootRadius, baseRadius)) * t;
      addPolar(radius, center - flankAngle(radius));
    }
    for (let i = 0; i <= 4; i += 1) {
      const angle = -flankAngle(outerRadius) + (2 * flankAngle(outerRadius) * i) / 4;
      addPolar(outerRadius, center + angle);
    }
    for (let i = flankSteps; i >= 0; i -= 1) {
      const t = i / flankSteps;
      const radius = Math.max(rootRadius, baseRadius) + (outerRadius - Math.max(rootRadius, baseRadius)) * t;
      addPolar(radius, center + flankAngle(radius));
    }
    addPolar(rootRadius, center + flankAngle(rootRadius));
  }
  const shape = new THREE.Shape(outline);
  const bore = Math.max(0, Number(p.bore) || 0);
  if (bore > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, Math.min(bore / 2, rootRadius * 0.95), 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: num(p, 'thickness', 6, 0.2),
    bevelEnabled: false,
    curveSegments: 16,
    steps: 1,
  });
  geometry.translate(0, 0, -num(p, 'thickness', 6, 0.2) / 2);
  return geometry;
}

function buildSpring(p) {
  const radius = num(p, 'diameter', 20) / 2;
  const wireRadius = num(p, 'wire', 1.2) / 2;
  const pitch = Math.max(num(p, 'pitch', 3), wireRadius * 2.05);
  const turns = num(p, 'turns', 6);
  const along = Math.max(32, Math.ceil(turns * 32));
  const around = Math.max(6, Math.round(num(p, 'segments', 12, 6)));
  const points = [];
  for (let i = 0; i <= along; i += 1) {
    const t = i / along;
    const angle = t * turns * Math.PI * 2;
    points.push(new THREE.Vector3(radius * Math.cos(angle), radius * Math.sin(angle), (t - 0.5) * turns * pitch));
  }
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const frames = curve.computeFrenetFrames(along, false);
  const positions = [];
  const indices = [];
  for (let i = 0; i <= along; i += 1) {
    const center = points[i];
    for (let j = 0; j < around; j += 1) {
      const angle = j * Math.PI * 2 / around;
      const vertex = center.clone()
        .addScaledVector(frames.normals[i], wireRadius * Math.cos(angle))
        .addScaledVector(frames.binormals[i], wireRadius * Math.sin(angle));
      positions.push(vertex.x, vertex.y, vertex.z);
    }
  }
  for (let i = 0; i < along; i += 1) {
    for (let j = 0; j < around; j += 1) {
      const next = (j + 1) % around;
      const a = i * around + j;
      const b = i * around + next;
      const c = (i + 1) * around + next;
      const d = (i + 1) * around + j;
      indices.push(a, b, c, a, c, d);
    }
  }
  const startCenter = positions.length / 3;
  positions.push(...points[0].toArray());
  const endCenter = positions.length / 3;
  positions.push(...points[along].toArray());
  for (let j = 0; j < around; j += 1) {
    const next = (j + 1) % around;
    indices.push(startCenter, next, j);
    const end = along * around;
    indices.push(endCenter, end + j, end + next);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function parseSketchContour(value) {
  const rows = String(value || '').split(/[\n;]+/).map((row) => row.trim()).filter(Boolean);
  const points = rows.map((row) => {
    const pair = row.split(/[,\s]+/).filter(Boolean).map(Number);
    if (pair.length !== 2 || !pair.every(Number.isFinite)) {
      throw new Error('В скетче укажите по две координаты X,Y в каждой строке');
    }
    return new THREE.Vector2(pair[0], pair[1]);
  });
  if (points.length > 2 && points[0].distanceToSquared(points[points.length - 1]) < 1e-12) points.pop();
  if (points.length < 3) throw new Error('Замкнутый скетч должен содержать не менее трёх точек');
  for (let i = 0; i < points.length; i += 1) {
    if (points[i].distanceToSquared(points[(i + 1) % points.length]) < 1e-12) {
      throw new Error('В скетче есть совпадающие соседние точки');
    }
  }
  const orient = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    for (let j = i + 1; j < points.length; j += 1) {
      if (j === i || j === (i + 1) % points.length || (j + 1) % points.length === i) continue;
      const c = points[j];
      const d = points[(j + 1) % points.length];
      if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) {
        throw new Error('Контур скетча пересекает сам себя');
      }
    }
  }
  const area = points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
  if (Math.abs(area) < 1e-8) throw new Error('Площадь скетча должна быть больше нуля');
  return points;
}

function buildSketch(p) {
  const profile = ['circle', 'polygon', 'contour', 'layers'].includes(p.profile) ? p.profile : 'rectangle';
  const revolving = p.operation === 'revolve';
  const layers = sketchLayers(p);
  const layered = p.profile === 'layers' || layers.length > 1;

  if (layered && !revolving) {
    const polygons = resolveSketchPolygons(layers);
    if (!polygons.length) throw new Error('Контур скетча пуст — проверьте булевы операции');
    const shapes = polygonsToShapes(polygons);
    const height = num(p, 'height', 10);
    const geometry = new THREE.ExtrudeGeometry(shapes, {
      depth: height,
      bevelEnabled: false,
      curveSegments: 32,
      steps: 1,
    });
    geometry.translate(0, 0, -height / 2);
    return geometry;
  }

  const shape = new THREE.Shape();
  let customShape = false;
  if (layered && revolving) {
    if (layers.length !== 1) {
      throw new Error('Revolve поддерживает один контур; для нескольких слоёв используйте Extrude');
    }
    let points = roundedContour(layers[0].points, layers[0].radii, 8);
    // Старые проекты могли сохранить профиль, пересекающий ось. Сдвигаем его
    // в положительную полуплоскость, чтобы Revolve не ломал запуск приложения.
    const minX = Math.min(...points.map((point) => point[0]));
    if (minX <= 0) {
      const shift = 0.01 - minX;
      points = points.map((point) => [point[0] + shift, point[1]]);
    }
    if (points.length < 3) throw new Error('Контур Revolve пуст');
    shape.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index += 1) {
      shape.lineTo(points[index][0], points[index][1]);
    }
    shape.closePath();
    customShape = true;
  }
  if (!customShape) {
    if (profile === 'contour') {
    const points = parseSketchContour(p.points);
    if (revolving) {
      const minX = Math.min(...points.map((point) => point.x));
      if (minX <= 0) {
        const shift = 0.01 - minX;
        for (const point of points) point.x += shift;
      }
    }
    shape.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i].x, points[i].y);
    shape.closePath();
  } else if (revolving && profile === 'rectangle') {
    const innerRadius = num(p, 'radius', 8);
    const outerRadius = innerRadius + num(p, 'depth', 12);
    const halfHeight = num(p, 'width', 20) / 2;
    shape.moveTo(innerRadius, -halfHeight);
    shape.lineTo(outerRadius, -halfHeight);
    shape.lineTo(outerRadius, halfHeight);
    shape.lineTo(innerRadius, halfHeight);
    shape.closePath();
  } else if (revolving && profile === 'circle') {
    shape.absarc(num(p, 'radius', 8) + num(p, 'depth', 6) / 2, 0, num(p, 'depth', 6) / 2, 0, Math.PI * 2, false);
  } else if (profile === 'circle') {
    shape.absarc(0, 0, num(p, 'radius', 8), 0, Math.PI * 2, false);
  } else if (profile === 'polygon') {
    const sides = Math.max(3, Math.min(64, Math.round(num(p, 'sides', 6, 3))));
    const radius = revolving ? num(p, 'depth', 12) / 2 : num(p, 'radius', 8);
    const offsetX = revolving ? num(p, 'radius', 8) + radius : 0;
    for (let i = 0; i < sides; i += 1) {
      const angle = i * Math.PI * 2 / sides;
      const x = offsetX + radius * Math.cos(angle);
      const y = radius * Math.sin(angle);
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
  } else {
    const width = num(p, 'width', 20);
    const depth = num(p, 'depth', 12);
    shape.moveTo(-width / 2, -depth / 2);
    shape.lineTo(width / 2, -depth / 2);
    shape.lineTo(width / 2, depth / 2);
    shape.lineTo(-width / 2, depth / 2);
    shape.closePath();
  }
  }
  if (!revolving) {
    const height = num(p, 'height', 10);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 32, steps: 1 });
    geometry.translate(0, 0, -height / 2);
    return geometry;
  }
  const angle = Math.max(1, Math.min(360, Number(p.angle) || 360)) * Math.PI / 180;
  const points = shape.extractPoints(32).shape;
  const geometry = new THREE.LatheGeometry(points, Math.max(24, Math.ceil(96 * angle / (Math.PI * 2))), 0, angle);
  if (angle < Math.PI * 2 - 1e-6) {
    const capProfile = [...points];
    if (capProfile.length > 2 && capProfile[0].distanceToSquared(capProfile[capProfile.length - 1]) < 1e-10) {
      capProfile.pop();
    }
    const capFaces = THREE.ShapeUtils.triangulateShape(capProfile, []);
    const capPoints = [];
    for (const face of capFaces) {
      const [a, b, c] = face.map((index) => capProfile[index]);
      capPoints.push(0, a.y, a.x, 0, b.y, b.x, 0, c.y, c.x);
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute(capPoints, 3));
    cap.computeVertexNormals();
    const endCap = cap.clone();
    const endPositions = endCap.attributes.position;
    for (let i = 0; i < endPositions.count; i += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        const first = endPositions.getComponent(i, axis);
        endPositions.setComponent(i, axis, endPositions.getComponent(i + 2, axis));
        endPositions.setComponent(i + 2, axis, first);
      }
    }
    endPositions.needsUpdate = true;
    endCap.rotateY(angle);
    geometry.deleteAttribute('uv');
    const surface = geometry.index ? geometry.toNonIndexed() : geometry;
    const caps = mergeGeometries([cap, endCap], false);
    const merged = caps ? mergeGeometries([surface, caps], false) : null;
    geometry.dispose();
    if (surface !== geometry) surface.dispose();
    cap.dispose();
    endCap.dispose();
    caps?.dispose();
    if (merged) {
      if (p.axis === 'x') merged.rotateZ(-Math.PI / 2);
      else merged.rotateX(Math.PI / 2);
      return merged;
    }
  }
  if (p.axis === 'x') geometry.rotateZ(-Math.PI / 2);
  else geometry.rotateX(Math.PI / 2);
  return geometry;
}

function roundedRectPoints(width, depth, radius, segments = 5) {
  const r = Math.max(0, Math.min(radius, width / 2, depth / 2));
  if (r < 1e-6) {
    return [
      new THREE.Vector2(-width / 2, -depth / 2),
      new THREE.Vector2(width / 2, -depth / 2),
      new THREE.Vector2(width / 2, depth / 2),
      new THREE.Vector2(-width / 2, depth / 2),
    ];
  }
  const corners = [
    [width / 2 - r, depth / 2 - r, 0],
    [-width / 2 + r, depth / 2 - r, Math.PI / 2],
    [-width / 2 + r, -depth / 2 + r, Math.PI],
    [width / 2 - r, -depth / 2 + r, Math.PI * 1.5],
  ];
  const points = [];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= segments; i += 1) {
      const angle = start + (Math.PI / 2) * i / segments;
      points.push(new THREE.Vector2(cx + r * Math.cos(angle), cy + r * Math.sin(angle)));
    }
  }
  return points;
}

function buildEnclosure(p) {
  const width = num(p, 'width', 30, 4);
  const depth = num(p, 'depth', 24, 4);
  const height = num(p, 'height', 18, 2);
  const wall = Math.min(num(p, 'wall', 1.5, 0.4), width / 3, depth / 3, height / 3);
  const radius = Math.max(0, Math.min(Number(p.cornerRadius) || 0, width / 2, depth / 2));
  const outer = roundedRectPoints(width, depth, radius);
  let inner = roundedRectPoints(width - 2 * wall, depth - 2 * wall, Math.max(0, radius - wall));
  if (!THREE.ShapeUtils.isClockWise(inner)) inner.reverse();
  const zBottom = -height / 2;
  const zTop = height / 2;
  const zFloor = zBottom + wall;
  const positions = [];
  const push = (a, b, c) => positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const pushAt = (a, b, c, z, reverse = false) => {
    const va = new THREE.Vector3(a.x, a.y, z);
    const vb = new THREE.Vector3(b.x, b.y, z);
    const vc = new THREE.Vector3(c.x, c.y, z);
    if (reverse) push(va, vc, vb);
    else push(va, vb, vc);
  };
  const sides = (contour, low, high) => {
    for (let i = 0; i < contour.length; i += 1) {
      const a = contour[i];
      const b = contour[(i + 1) % contour.length];
      const aLow = new THREE.Vector3(a.x, a.y, low);
      const bLow = new THREE.Vector3(b.x, b.y, low);
      const aHigh = new THREE.Vector3(a.x, a.y, high);
      const bHigh = new THREE.Vector3(b.x, b.y, high);
      push(aLow, bLow, bHigh);
      push(aLow, bHigh, aHigh);
    }
  };
  const bottomFaces = THREE.ShapeUtils.triangulateShape(outer, []);
  for (const face of bottomFaces) pushAt(...face.map((index) => outer[index]), zBottom, true);
  const floorContour = [...inner].reverse();
  for (const face of THREE.ShapeUtils.triangulateShape(floorContour, [])) {
    pushAt(...face.map((index) => floorContour[index]), zFloor);
  }
  const topFaces = THREE.ShapeUtils.triangulateShape(outer, [inner]);
  const capPoints = [...outer, ...inner];
  for (const face of topFaces) pushAt(...face.map((index) => capPoints[index]), zTop);
  sides(outer, zBottom, zTop);
  sides(inner, zFloor, zTop);
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  body.computeVertexNormals();
  const lid = buildEnclosureLid({
    width,
    depth,
    thickness: wall,
    cornerRadius: radius,
    vents: p.vents,
    ventDiameter: p.ventDiameter,
  });
  lid.translate(0, 0, zTop + wall / 2 + 0.4);
  lid.deleteAttribute('uv');
  const bodyFlat = body.index ? body.toNonIndexed() : body;
  const lidFlat = lid.index ? lid.toNonIndexed() : lid;
  const combined = p.lidSeparate
    ? bodyFlat.clone()
    : mergeGeometries([bodyFlat, lidFlat], false);
  if (combined !== bodyFlat) body.dispose();
  if (combined !== lidFlat) lid.dispose();
  if (bodyFlat !== body) bodyFlat.dispose();
  if (lidFlat !== lid) lidFlat.dispose();
  return combined || new THREE.BoxGeometry(width, depth, height);
}

function addCircleHole(shape, x, y, radius, segments = 20) {
  const points = [];
  for (let i = segments - 1; i >= 0; i -= 1) {
    const angle = (i / segments) * Math.PI * 2;
    points.push(new THREE.Vector2(x + radius * Math.cos(angle), y + radius * Math.sin(angle)));
  }
  const hole = new THREE.Path();
  hole.setFromPoints(points);
  hole.closePath();
  shape.holes.push(hole);
}

function extrudeCentered(shape, thickness) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 16,
    steps: 1,
  });
  geometry.translate(0, 0, -thickness / 2);
  return geometry;
}

function buildEnclosureLid(p) {
  const shape = new THREE.Shape();
  const width = num(p, 'width', 30);
  const depth = num(p, 'depth', 24);
  const points = roundedRectPoints(width, depth, Math.max(0, Number(p.cornerRadius) || 0));
  shape.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i].x, points[i].y);
  shape.closePath();
  const count = Math.max(0, Math.min(6, Math.round(Number(p.vents) || 0)));
  const holeRadius = Math.max(0.5, Math.min(Number(p.ventDiameter) || 3, depth / 8)) / 2;
  for (let row = 0; row < count; row += 1) {
    const y = (row - (count - 1) / 2) * Math.min(4, depth / (count + 1));
    for (let column = -2; column <= 2; column += 1) {
      addCircleHole(shape, column * Math.min(5, width / 7), y, holeRadius, 16);
    }
  }
  return extrudeCentered(shape, num(p, 'thickness', 1.5, 0.4));
}

function buildJar(p) {
  const radius = num(p, 'radius', 16);
  const height = num(p, 'height', 32);
  const wall = Math.min(num(p, 'wall', 1.2, 0.4), radius * 0.4, height * 0.3);
  const inner = radius - wall;
  const bottom = wall;
  const profile = [
    new THREE.Vector2(radius, -height / 2),
    new THREE.Vector2(radius, height / 2),
    new THREE.Vector2(inner, height / 2),
    new THREE.Vector2(inner, -height / 2 + bottom),
    new THREE.Vector2(0, -height / 2 + bottom),
    new THREE.Vector2(0, -height / 2),
  ];
  const geometry = latheProfile(profile, 48);
  if (p.lidSeparate) return geometry;
  const lid = buildJarLid({ radius, thickness: 2 });
  lid.translate(0, 0, height / 2 + 1.1);
  const a = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const b = lid.index ? lid.toNonIndexed() : lid.clone();
  a.deleteAttribute('uv');
  b.deleteAttribute('uv');
  const result = mergeGeometries([a, b], false);
  geometry.dispose();
  lid.dispose();
  a.dispose();
  b.dispose();
  if (!result) throw new Error('Не удалось собрать банку с крышкой');
  return result;
}

function buildJarLid(p) {
  const radius = num(p, 'radius', 16);
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius + 1, 0, Math.PI * 2, false);
  return extrudeCentered(shape, num(p, 'thickness', 2, 0.5));
}

function buildQuickConnect(p) {
  const radius = num(p, 'diameter', 12) / 2;
  const inner = Math.max(1, radius - num(p, 'wall', 1.5, 0.4));
  const length = num(p, 'length', 28);
  const barbs = Math.max(1, Math.min(6, Math.round(num(p, 'barbCount', 3))));
  const profile = [
    new THREE.Vector2(inner, -length / 2),
    new THREE.Vector2(radius, -length / 2),
    new THREE.Vector2(radius, -length * 0.2),
  ];
  for (let i = 0; i < barbs; i += 1) {
    const z = -length * 0.2 + ((length * 0.65) * i) / barbs;
    profile.push(
      new THREE.Vector2(radius * 1.25, z + length * 0.035),
      new THREE.Vector2(radius, z + length * 0.09),
    );
  }
  profile.push(
    new THREE.Vector2(radius, length / 2),
    new THREE.Vector2(inner, length / 2),
    new THREE.Vector2(inner, -length / 2),
  );
  return latheProfile(profile, 48);
}

function latheProfile(profile, segments) {
  const points = profile.map((point) => point.clone());
  if (points.length > 2 && points[0].distanceToSquared(points[points.length - 1]) < 1e-12) {
    points.pop();
  }
  const vertices = [];
  const rings = points.map((point) => {
    if (point.x <= 1e-8) {
      const index = vertices.length / 3;
      vertices.push(0, 0, point.y);
      return { center: index };
    }
    const start = vertices.length / 3;
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.push(point.x * Math.cos(angle), point.x * Math.sin(angle), point.y);
    }
    return { start };
  });
  const indices = [];
  const addTriangle = (a, b, c) => indices.push(a, b, c);
  for (let ring = 0; ring < rings.length; ring += 1) {
    const first = rings[ring];
    const second = rings[(ring + 1) % rings.length];
    if (first.center !== undefined && second.center !== undefined) continue;
    for (let i = 0; i < segments; i += 1) {
      const next = (i + 1) % segments;
      if (first.center !== undefined) {
        addTriangle(first.center, second.start + next, second.start + i);
      } else if (second.center !== undefined) {
        addTriangle(first.start + i, first.start + next, second.center);
      } else {
        addTriangle(first.start + i, first.start + next, second.start + next);
        addTriangle(first.start + i, second.start + next, second.start + i);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function buildBolt(p) {
  const diameter = num(p, 'diameter', 4, 1);
  const radius = diameter / 2;
  const length = num(p, 'length', 20);
  const headHeight = num(p, 'headHeight', 2.8, 1);
  const headRadius = Math.max(radius * 1.7, radius + 1);
  const profile = [
    new THREE.Vector2(0, -length / 2),
    new THREE.Vector2(radius * 0.82, -length / 2),
    new THREE.Vector2(radius, -length / 2 + Math.min(0.6, length / 8)),
    new THREE.Vector2(radius, length / 2),
    new THREE.Vector2(headRadius, length / 2),
    new THREE.Vector2(headRadius, length / 2 + headHeight),
    new THREE.Vector2(0, length / 2 + headHeight),
  ];
  return latheProfile(profile, 48);
}

function buildCableGland(p) {
  const radius = num(p, 'diameter', 12) / 2;
  const inner = Math.max(1, radius - num(p, 'wall', 1.5, 0.4));
  const length = num(p, 'length', 16);
  const profile = [
    new THREE.Vector2(inner, -length / 2),
    new THREE.Vector2(radius, -length / 2),
    new THREE.Vector2(radius, -length * 0.2),
    new THREE.Vector2(radius * 1.35, -length * 0.2),
    new THREE.Vector2(radius * 1.35, length * 0.15),
    new THREE.Vector2(radius * 1.05, length * 0.15),
    new THREE.Vector2(radius * 1.05, length / 2),
    new THREE.Vector2(inner, length / 2),
    new THREE.Vector2(inner, -length / 2),
  ];
  return latheProfile(profile, 48);
}

function buildWasher(p) {
  const outer = num(p, 'outerDiameter', 12) / 2;
  const inner = Math.min(num(p, 'innerDiameter', 4.5) / 2, outer * 0.8);
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return extrudeCentered(shape, num(p, 'thickness', 1.5));
}

function buildKnob(p) {
  const radius = num(p, 'radius', 12);
  const ribs = Math.max(0, Math.min(32, Math.round(Number(p.ribs) || 0)));
  const outer = new THREE.Shape();
  const points = Math.max(48, ribs * 4);
  for (let i = 0; i < points; i += 1) {
    const r = ribs && i % 4 === 0 ? radius * 1.05 : radius;
    const angle = (i / points) * Math.PI * 2;
    const x = r * Math.cos(angle);
    const y = r * Math.sin(angle);
    if (i === 0) outer.moveTo(x, y);
    else outer.lineTo(x, y);
  }
  outer.closePath();
  const bore = Math.max(0, Number(p.bore) || 0);
  if (bore > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, Math.min(bore / 2, radius * 0.8), 0, Math.PI * 2, true);
    outer.holes.push(hole);
  }
  return extrudeCentered(outer, num(p, 'height', 10));
}

function buildBracket(p) {
  const width = num(p, 'width', 30);
  const height = num(p, 'height', 30);
  const length = num(p, 'length', 24);
  const thickness = Math.min(num(p, 'thickness', 3), width / 3, height / 3);
  const count = Math.max(1, Math.min(5, Math.round(num(p, 'holeCount', 2))));
  const holeRadius = Math.min(
    num(p, 'holeDiameter', 4) / 2,
    Math.min(width, height, length) * 0.18,
  );
  const spacing = num(p, 'holeSpacing', 12);
  const usable = Math.max(0, length / 2 - thickness - holeRadius - 1);
  const step = count > 1 ? Math.min(spacing, (usable * 2) / (count - 1)) : 0;
  const holeZ = Array.from({ length: count }, (_, index) =>
    (index - (count - 1) / 2) * step);

  // Горизонтальная полка: отверстия сверлятся по нормали Y (через толщину).
  const horizontal = new THREE.Shape();
  horizontal.moveTo(-width / 2, -length / 2);
  horizontal.lineTo(width / 2, -length / 2);
  horizontal.lineTo(width / 2, length / 2);
  horizontal.lineTo(-width / 2, length / 2);
  horizontal.closePath();
  // Вертикальная полка: отверстия по нормали X.
  const vertical = new THREE.Shape();
  vertical.moveTo(-length / 2, -height / 2);
  vertical.lineTo(length / 2, -height / 2);
  vertical.lineTo(length / 2, height / 2);
  vertical.lineTo(-length / 2, height / 2);
  vertical.closePath();
  for (const z of holeZ) {
    addCircleHole(horizontal, 0, z, holeRadius);
    addCircleHole(vertical, z, 0, holeRadius);
  }

  const horizontalPlate = new THREE.ExtrudeGeometry(horizontal, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 40,
  });
  horizontalPlate.rotateX(Math.PI / 2);
  horizontalPlate.translate(0, -height / 2 + thickness, 0);

  const verticalPlate = new THREE.ExtrudeGeometry(vertical, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 40,
  });
  verticalPlate.rotateY(Math.PI / 2);
  verticalPlate.translate(-width / 2, 0, 0);

  if (isManifoldReady()) {
    const unified = unionSolids(horizontalPlate, [verticalPlate]);
    horizontalPlate.dispose();
    verticalPlate.dispose();
    if (unified) return unified;
  }

  const merged = mergeGeometries([horizontalPlate, verticalPlate], false);
  if (!merged) {
    verticalPlate.dispose();
    return horizontalPlate;
  }
  horizontalPlate.dispose();
  verticalPlate.dispose();
  return merged;
}

function buildFlexHinge(p) {
  const width = num(p, 'width', 28);
  const length = num(p, 'length', 40);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -length / 2);
  shape.lineTo(width / 2, -length / 2);
  shape.lineTo(width / 2, length / 2);
  shape.lineTo(-width / 2, length / 2);
  shape.closePath();
  const count = Math.max(2, Math.min(16, Math.round(num(p, 'slotCount', 8))));
  const slot = Math.min(
    num(p, 'slotWidth', 1),
    width / 3,
    (length / (count + 1)) * 0.72,
  );
  for (let i = 0; i < count; i += 1) {
    const y = (i - (count - 1) / 2) * (length / (count + 1));
    const hole = new THREE.Path();
    const left = i % 2 === 0 ? -width * 0.44 : -width * 0.08;
    const right = i % 2 === 0 ? width * 0.08 : width * 0.44;
    hole.moveTo(left, y - slot / 2);
    hole.lineTo(right, y - slot / 2);
    hole.lineTo(right, y + slot / 2);
    hole.lineTo(left, y + slot / 2);
    hole.closePath();
    shape.holes.push(hole);
  }
  return extrudeCentered(shape, num(p, 'thickness', 1.2, 0.4));
}

function buildVentilation(p) {
  const width = num(p, 'width', 40);
  const height = num(p, 'height', 30);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -height / 2);
  shape.lineTo(width / 2, -height / 2);
  shape.lineTo(width / 2, height / 2);
  shape.lineTo(-width / 2, height / 2);
  shape.closePath();
  const columns = Math.max(2, Math.min(12, Math.round(num(p, 'columns', 6))));
  const rows = Math.max(2, Math.min(10, Math.round(num(p, 'rows', 4))));
  const holeRadius = Math.min(
    num(p, 'holeDiameter', 3) / 2,
    (width / (columns + 1)) * 0.42,
    (height / (rows + 1)) * 0.42,
  );
  for (let row = 0; row < rows; row += 1) {
    const y = (row - (rows - 1) / 2) * height / (rows + 1);
    for (let column = 0; column < columns; column += 1) {
      const x = (column - (columns - 1) / 2) * width / (columns + 1);
      addCircleHole(shape, x, y, holeRadius, 16);
    }
  }
  return extrudeCentered(shape, num(p, 'thickness', 2));
}

function buildPipeClamp(p) {
  const radius = num(p, 'pipeDiameter', 16) / 2;
  const wall = num(p, 'wall', 3, 0.8);
  return buildTube({
    outerRadius: radius + wall,
    innerRadius: Math.max(radius * 0.35, radius),
    height: num(p, 'width', 24),
    sides: 48,
  });
}

function buildEnclosureLidShape(p) {
  return buildEnclosureLid(p);
}

function buildRoof(p) {
  const width = num(p, 'width', 24);
  const depth = num(p, 'depth', 20);
  const height = num(p, 'height', 12);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

function buildRoundRoof(p) {
  const width = num(p, 'width', 24);
  const depth = num(p, 'depth', 20);
  const segments = Math.round(num(p, 'segments', 32, 8));
  const radius = width / 2;
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i += 1) {
    const angle = Math.PI - (Math.PI * i) / segments;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: segments,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -radius / 2);
  return geometry;
}

function buildThread(p) {
  const family = p.family === 'pipe' ? 'pipe' : 'metric';
  const fit = p.fit === 'internal' ? 'internal' : 'external';
  const clearance = Math.max(0.1, Math.min(0.4, Number(p.clearance) || 0.2));
  const nominalDiameter = num(p, 'diameter', 8, 1);
  const pitch = Math.min(
    num(p, 'pitch', family === 'pipe' ? 1.814 : 1.25, 0.2),
    nominalDiameter * 0.5,
  );
  const length = num(p, 'length', 20, 1);
  const segments = Math.max(16, Math.round(num(p, 'segments', 48, 16)));
  const effectiveDiameter = Math.max(
    1,
    nominalDiameter + (fit === 'internal' ? clearance : -clearance),
  );
  const rMajor = effectiveDiameter / 2;
  const depthFactor = family === 'pipe'
    ? 0.6403
    : fit === 'internal'
      ? 0.54126587735
      : 0.6134345;
  const rMinor = Math.max(
    rMajor - Math.min(depthFactor * pitch, rMajor * 0.45),
    rMajor * 0.3,
  );
  const threadDepth = rMajor - rMinor;
  // Гребень занимает почти половину окружности на срезе — так винт
  // выглядит как спираль, а не как набор квадратных колец.
  const crestFraction = family === 'pipe' ? 0.12 : fit === 'internal' ? 0.25 : 0.125;
  const rootFraction = family === 'pipe' ? 0.82 : fit === 'internal' ? 0.875 : 5 / 6;
  const turns = length / pitch;
  const slices = Math.max(8, Math.min(1600, Math.round(turns * 16)));
  const n = Math.max(16, segments);
  const stepZ = length / slices;
  const positions = [];
  const indices = [];

  for (let s = 0; s <= slices; s += 1) {
    const z = -length / 2 + s * stepZ;
    const twist = (2 * Math.PI * z) / pitch;
    for (let j = 0; j < n; j += 1) {
      const angle = (2 * Math.PI * j) / n;
      let delta = angle - twist;
      delta = ((delta + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      const t = Math.abs(delta) / Math.PI;
      const progress = t <= crestFraction
        ? 1
        : t >= rootFraction
          ? 0
          : (rootFraction - t) / (rootFraction - crestFraction);
      const lift = family === 'metric' && fit === 'internal' ? 1 - progress : progress;
      const r = rMinor + threadDepth * lift;
      positions.push(r * Math.cos(angle), r * Math.sin(angle), z);
    }
  }

  for (let s = 0; s < slices; s += 1) {
    for (let j = 0; j < n; j += 1) {
      const jNext = (j + 1) % n;
      const a = s * n + j;
      const b = s * n + jNext;
      const c = (s + 1) * n + jNext;
      const d = (s + 1) * n + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const topCenter = positions.length / 3;
  positions.push(0, 0, length / 2);
  const bottomCenter = positions.length / 3;
  positions.push(0, 0, -length / 2);
  const topStart = slices * n;
  for (let j = 0; j < n; j += 1) {
    const jNext = (j + 1) % n;
    indices.push(topCenter, topStart + j, topStart + jNext);
    indices.push(bottomCenter, jNext, j);
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  raw.setIndex(indices);
  raw.computeVertexNormals();
  const smooth = computeCreaseNormals(raw, 32);
  raw.dispose();
  if (smooth) return smooth;
  const fallback = new THREE.BufferGeometry();
  fallback.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  fallback.setIndex(indices);
  fallback.computeVertexNormals();
  return fallback;
}

const BUILDERS = {
  box: buildBox,
  cylinder: buildCylinder,
  sphere: buildSphere,
  cone: buildCone,
  torus: buildTorus,
  tube: buildTube,
  wedge: buildWedge,
  text: buildText,
  pyramid: buildPyramid,
  hemisphere: buildHemisphere,
  capsule: buildCapsule,
  prism: buildPrism,
  star: buildStar,
  gear: buildGear,
  spring: buildSpring,
  enclosure: buildEnclosure,
  enclosureLid: buildEnclosureLidShape,
  jar: buildJar,
  jarLid: buildJarLid,
  quickConnect: buildQuickConnect,
  bolt: buildBolt,
  bracket: buildBracket,
  flexHinge: buildFlexHinge,
  ventilation: buildVentilation,
  cableGland: buildCableGland,
  washer: buildWasher,
  knob: buildKnob,
  pipeClamp: buildPipeClamp,
  sketch: buildSketch,
  roof: buildRoof,
  roundroof: buildRoundRoof,
  thread: buildThread,
};

export function createShapeNode(kind, overrides = {}) {
  const def = SHAPE_DEFS[kind];
  if (!def) throw new Error(`Неизвестная фигура: ${kind}`);
  return {
    id: overrides.id || `s${Math.random().toString(36).slice(2, 9)}`,
    type: 'shape',
    kind,
    name: overrides.name || def.name,
    params: { ...def.defaults, ...(overrides.params || {}) },
    pos: overrides.pos || [0, 0, 0],
    rot: overrides.rot || [0, 0, 0],
    scale: overrides.scale || [1, 1, 1],
    color: overrides.color || '#f2a65a',
    opacity: overrides.opacity ?? 1,
    isHole: Boolean(overrides.isHole),
    visible: overrides.visible !== false,
  };
}

export function createMeshNode(assetId, name, overrides = {}) {
  return {
    id: overrides.id || `m${Math.random().toString(36).slice(2, 9)}`,
    type: 'shape',
    kind: 'mesh',
    name: name || 'Импорт',
    params: {},
    assetId,
    pos: overrides.pos || [0, 0, 0],
    rot: overrides.rot || [0, 0, 0],
    scale: overrides.scale || [1, 1, 1],
    color: overrides.color || '#9fb4cf',
    opacity: overrides.opacity ?? 1,
    isHole: Boolean(overrides.isHole),
    visible: overrides.visible !== false,
  };
}

const geometryCache = new Map();

export function getBaseGeometry(node, assets) {
  if (node.kind === 'mesh') {
    const asset = assets && assets.get(node.assetId);
    return asset ? asset.geometry : null;
  }
  const signature = JSON.stringify(node.params || {});
  const cached = geometryCache.get(node.id);
  if (cached && cached.signature === signature && cached.kind === node.kind) {
    return cached.geometry;
  }
  const builder = BUILDERS[node.kind];
  if (!builder) return null;
  if (cached) cached.geometry.dispose();
  const geometry = normalizeGeometry(builder(node.params || {}));
  geometryCache.set(node.id, {
    signature,
    kind: node.kind,
    geometry,
  });
  return geometry;
}

export function disposeGeometry(nodeId) {
  const cached = geometryCache.get(nodeId);
  if (cached) {
    cached.geometry.dispose();
    geometryCache.delete(nodeId);
  }
}

export function clearGeometryCache() {
  for (const cached of geometryCache.values()) cached.geometry.dispose();
  geometryCache.clear();
}
