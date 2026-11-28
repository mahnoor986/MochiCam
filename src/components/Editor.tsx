// decorate a photo: drag stickers around, doodle on it, undo, then "done" hands back a new jpeg.
// full-screen overlay; used from the camera (before saving) and from the gallery viewer.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/IconButton';
import { PillButton } from '@/components/PillButton';
import { Squishable } from '@/components/Squishable';
import { color, radius, shadow, type, useLayout } from '@/theme';

type Sticker = { id: number; glyph: string; x: number; y: number; size: number };
type Stroke = { color: string; size: number; pts: [number, number][] };
type Action = { kind: 'sticker'; id: number } | { kind: 'stroke' };

const GLYPHS = ['💖', '✨', '⭐', '🌸', '🎀', '🍓', '🐰', '☁️', '🌈', '🫧', '🍡', '🧸', '🦋', '🌷', '😍', '🥹'];
const COLORS = [color.pinkDeep, color.white, color.plum, color.butterDeep, color.mintDeep, color.lavDeep, '#6EC6FF'];
const PEN_SIZES = [5, 10, 18];
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const MAX_EDGE = 1600;

type Props = { uri: string; onDone: (uri: string) => void; onCancel: () => void };

export function Editor({ uri, onDone, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  const { gutter, width, height } = useLayout();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const strokes = useRef<Stroke[]>([]);
  const stickers = useRef<Sticker[]>([]);
  const history = useRef<Action[]>([]);
  const nextId = useRef(1);
  const selectedRef = useRef<number | null>(null);
  const drawing = useRef<Stroke | null>(null);
  const drag = useRef<{ id: number; dx: number; dy: number } | null>(null);

  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [tool, setTool] = useState<'sticker' | 'draw'>('sticker');
  const [pen, setPen] = useState(COLORS[0]);
  const [penSize, setPenSize] = useState(PEN_SIZES[1]);
  const [selected, setSelectedState] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const setSelected = (id: number | null) => {
    selectedRef.current = id;
    setSelectedState(id);
  };

  const paint = useCallback((forExport = false) => {
    const c = canvasRef.current;
    const img = imgRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !img || !ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes.current) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.beginPath();
      s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const st of stickers.current) {
      ctx.font = `${st.size}px ${EMOJI_FONT}`;
      ctx.fillText(st.glyph, st.x, st.y);
      if (!forExport && st.id === selectedRef.current) {
        const r = st.size * 0.62;
        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.lineWidth = Math.max(3, c.width / 200);
        ctx.strokeStyle = color.pinkDeep;
        ctx.beginPath();
        ctx.roundRect(st.x - r, st.y - r, r * 2, r * 2, r * 0.3);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, []);

  // load the photo, size the canvas to it
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      imgRef.current = img;
      setDims({ w: Math.round(img.naturalWidth * k), h: Math.round(img.naturalHeight * k) });
    };
    img.onerror = () => setFailed(true);
    img.src = uri;
  }, [uri]);

  useEffect(() => {
    if (dims) paint();
  }, [dims, paint]);

  const pos = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  };

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    if (tool === 'draw') {
      const stroke: Stroke = { color: pen, size: (penSize * c.width) / 400, pts: [[x, y]] };
      strokes.current.push(stroke);
      history.current.push({ kind: 'stroke' });
      drawing.current = stroke;
    } else {
      const hit = [...stickers.current].reverse().find((s) => Math.hypot(s.x - x, s.y - y) <= s.size * 0.62);
      if (hit) drag.current = { id: hit.id, dx: hit.x - x, dy: hit.y - y };
      setSelected(hit?.id ?? null);
    }
    paint();
  };

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const [x, y] = pos(e);
    if (drawing.current) {
      drawing.current.pts.push([x, y]);
      paint();
    } else if (drag.current) {
      const st = stickers.current.find((s) => s.id === drag.current?.id);
      if (st) {
        st.x = x + drag.current.dx;
        st.y = y + drag.current.dy;
        paint();
      }
    }
  };

  const onUp = () => {
    drawing.current = null;
    drag.current = null;
  };

  const addSticker = (glyph: string) => {
    const c = canvasRef.current;
    if (!c) return;
    const jitter = () => (Math.random() - 0.5) * c.width * 0.18;
    const st: Sticker = { id: nextId.current++, glyph, x: c.width / 2 + jitter(), y: c.height / 2 + jitter(), size: c.width * 0.2 };
    stickers.current.push(st);
    history.current.push({ kind: 'sticker', id: st.id });
    setTool('sticker');
    setSelected(st.id);
    paint();
  };

  const resize = (factor: number) => {
    const c = canvasRef.current;
    const st = stickers.current.find((s) => s.id === selectedRef.current);
    if (!c || !st) return;
    st.size = Math.min(c.width * 0.9, Math.max(c.width * 0.06, st.size * factor));
    paint();
  };

  const removeSticker = (id: number) => {
    stickers.current = stickers.current.filter((s) => s.id !== id);
    history.current = history.current.filter((a) => !(a.kind === 'sticker' && a.id === id));
    if (selectedRef.current === id) setSelected(null);
    paint();
  };

  const undo = () => {
    const last = history.current.pop();
    if (!last) return;
    if (last.kind === 'stroke') strokes.current.pop();
    else {
      stickers.current = stickers.current.filter((s) => s.id !== last.id);
      if (selectedRef.current === last.id) setSelected(null);
    }
    paint();
  };

  const finish = () => {
    const c = canvasRef.current;
    if (!c) return onCancel();
    paint(true);
    onDone(c.toDataURL('image/jpeg', 0.9));
  };

  // fit the photo between the top bar and the tool tray
  const maxW = Math.min(width - gutter * 2, 440);
  const maxH = Math.max(160, height - insets.top - insets.bottom - 330);
  const scale = dims ? Math.min(maxW / dims.w, maxH / dims.h) : 1;

  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      accessibilityViewIsModal
      accessibilityLabel="decorate photo"
      style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16, paddingHorizontal: gutter }]}
    >
      <View style={styles.bar}>
        <IconButton icon="close" label="cancel decorating" strokeWidth={2.6} onPress={onCancel} />
        <Text style={[type.title, styles.title]} accessibilityRole="header">
          decorate ✨
        </Text>
        <IconButton icon="undo" label="undo last change" onPress={undo} />
      </View>

      <View style={styles.stage}>
        {failed && <Text style={[type.body, styles.sub]}>could not open this photo ♡</Text>}
        {dims && (
          <canvas
            ref={canvasRef}
            width={dims.w}
            height={dims.h}
            aria-label="photo canvas"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            style={{
              width: dims.w * scale,
              height: dims.h * scale,
              borderRadius: 20,
              touchAction: 'none',
              cursor: tool === 'draw' ? 'crosshair' : 'grab',
              boxShadow: '0px 12px 30px rgba(107,74,94,0.22)',
            }}
          />
        )}
      </View>

      <View style={styles.tabs}>
        {(['sticker', 'draw'] as const).map((t) => (
          <Squishable
            key={t}
            onPress={() => setTool(t)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tool === t }}
            accessibilityLabel={t === 'sticker' ? 'stickers' : 'draw'}
            style={[styles.tab, tool === t && styles.tabOn]}
          >
            <Text style={[styles.tabText, tool === t && styles.tabTextOn]}>{t === 'sticker' ? 'stickers' : 'draw'}</Text>
          </Squishable>
        ))}
      </View>

      <View style={styles.tray}>
        {tool === 'sticker' ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
              {GLYPHS.map((g) => (
                <Squishable key={g} onPress={() => addSticker(g)} accessibilityRole="button" accessibilityLabel={`add ${g} sticker`} style={styles.glyph}>
                  <Text style={styles.glyphText}>{g}</Text>
                </Squishable>
              ))}
            </ScrollView>
            <View style={styles.selRow}>
              {selected !== null ? (
                <>
                  <Squishable onPress={() => resize(1 / 1.2)} accessibilityRole="button" accessibilityLabel="smaller" style={styles.mini}>
                    <Text style={styles.miniText}>smaller</Text>
                  </Squishable>
                  <Squishable onPress={() => resize(1.2)} accessibilityRole="button" accessibilityLabel="bigger" style={styles.mini}>
                    <Text style={styles.miniText}>bigger</Text>
                  </Squishable>
                  <Squishable onPress={() => removeSticker(selected)} accessibilityRole="button" accessibilityLabel="remove sticker" style={styles.mini}>
                    <Text style={styles.miniText}>remove</Text>
                  </Squishable>
                </>
              ) : (
                <Text style={[type.caption, styles.sub]}>tap a sticker to add it, then drag it ♡</Text>
              )}
            </View>
          </>
        ) : (
          <>
            <View style={styles.row}>
              {COLORS.map((c) => (
                <Squishable
                  key={c}
                  onPress={() => setPen(c)}
                  accessibilityRole="button"
                  accessibilityLabel={`pen color ${c}`}
                  accessibilityState={{ selected: pen === c }}
                  style={[styles.swatch, { backgroundColor: c }, pen === c && styles.swatchOn]}
                />
              ))}
            </View>
            <View style={styles.selRow}>
              {PEN_SIZES.map((s) => (
                <Squishable
                  key={s}
                  onPress={() => setPenSize(s)}
                  accessibilityRole="button"
                  accessibilityLabel={`pen size ${s}`}
                  accessibilityState={{ selected: penSize === s }}
                  style={[styles.sizeChip, penSize === s && styles.tabOn]}
                >
                  <View style={{ width: s + 4, height: s + 4, borderRadius: 99, backgroundColor: color.plum }} />
                </Squishable>
              ))}
            </View>
          </>
        )}
      </View>

      <PillButton label="done ♡" onPress={finish} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 20, backgroundColor: color.cream, gap: 12 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, color: color.plum },
  sub: { color: color.plumSoft },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', alignSelf: 'center', gap: 8, padding: 5, borderRadius: radius.pill, backgroundColor: color.pinkSoft },
  tab: { height: 38, paddingHorizontal: 22, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: color.white, boxShadow: shadow.soft },
  tabText: { ...type.heading, fontSize: 16, lineHeight: 20, color: color.plumSoft, includeFontPadding: false },
  tabTextOn: { color: color.plum },
  tray: { minHeight: 96, gap: 8, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 4 },
  glyph: { width: 52, height: 52, borderRadius: radius.md, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center', boxShadow: shadow.soft },
  glyphText: { fontSize: 28, lineHeight: 34 },
  selRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, minHeight: 36 },
  mini: { height: 34, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: color.white, justifyContent: 'center', boxShadow: shadow.soft },
  miniText: { ...type.caption, color: color.plum },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: 'rgba(107,74,94,0.18)' },
  swatchOn: { boxShadow: `0px 0px 0px 3px ${color.white}, 0px 0px 0px 6px ${color.pinkDeep}` },
  sizeChip: { width: 52, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: color.pinkSoft },
});
