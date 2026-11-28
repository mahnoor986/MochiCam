// gallery: today / earlier grid with search, filters + sort, select mode (favorite / download / share / delete),
// full view with favorite, decorate, download, share + delete, undo after deleting, sleepy empty state
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/BottomSheet';
import { Cloud } from '@/components/Cloud';
import { Editor } from '@/components/Editor';
import { FavBadge, FavButton } from '@/components/FavButton';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/IconButton';
import { Mochi } from '@/components/Mochi';
import { PillButton } from '@/components/PillButton';
import { screenEnter } from '@/components/Screen';
import { Squishable } from '@/components/Squishable';
import { StorageMochi } from '@/components/StorageMochi';
import { StripFrame, type StripLook } from '@/components/StripFrame';
import { useToast } from '@/components/Toast';
import { UndoBar } from '@/components/UndoBar';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { stampOf, whenOf } from '@/lib/dates';
import { filterById } from '@/lib/filters';
import { faceById } from '@/lib/faces';
import { asFrame, frameName } from '@/lib/frames';
import { downloadImage, shareImage } from '@/lib/share';
import { sound } from '@/lib/sound';
import type { GalleryItem } from '@/lib/storage';
import { useTummy } from '@/lib/tummy';
import { downloadZip, shareMany } from '@/lib/zip';
import { useApp } from '@/state/AppState';
import { color, radius, shadow, springEase, type, useLayout } from '@/theme';

const GAP = 8;

type Show = 'all' | 'favorites' | 'photos' | 'strips';
type Sort = 'newest' | 'oldest';
const SHOWS: { id: Show; label: string }[] = [
  { id: 'all', label: 'all' },
  { id: 'favorites', label: '♡ favorites' },
  { id: 'photos', label: 'photos' },
  { id: 'strips', label: 'strips' },
];

const isGif = (it: GalleryItem) => it.uri.startsWith('data:image/gif');

/** everything someone might type to find an item */
const haystack = (it: GalleryItem) =>
  [
    filterById(it.filter).name,
    it.face ? faceById(it.face).name : '',
    it.caption,
    whenOf(it.createdAt),
    stampOf(it.createdAt),
    it.type === 'strip' ? 'strip 4-cut' : 'photo',
    isGif(it) ? 'gif' : '',
    it.favorite ? 'favorite' : '',
  ]
    .join(' ')
    .toLowerCase();

function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Squishable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Squishable>
  );
}

const lookOf = (it: GalleryItem): StripLook => ({
  shots: it.shots ?? [],
  frame: asFrame(it.frame),
  caption: it.caption,
  showCaption: it.showCaption,
  showDate: it.showDate,
  createdAt: it.createdAt,
});

function Zz() {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [reduced, t]);
  const style = useAnimatedStyle(() => ({ opacity: 0.5 + 0.5 * t.value, transform: [{ translateY: -8 * t.value }] }));
  return <Animated.Text style={[styles.zz, style]}>z z</Animated.Text>;
}

function Empty() {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyArt}>
        <Cloud width={210} style={styles.emptyCloud} />
        <Mochi size={130} mood="sleep" style={styles.emptyMochi} />
        <Zz />
      </View>
      <Text style={[type.title, styles.plum, styles.center]}>no photos yet</Text>
      <Text style={[type.body, styles.sub, styles.center]}>your cute moments will live here ✨</Text>
      <PillButton label="start booth ♡" onPress={() => router.dismissTo('/camera')} style={styles.emptyBtn} />
    </View>
  );
}

function Cell({
  item,
  size,
  picked,
  selecting,
  onPress,
}: {
  item: GalleryItem;
  size: number;
  picked: boolean;
  selecting: boolean;
  onPress: () => void;
}) {
  const strip = item.type === 'strip';
  const miniW = Math.min(44, Math.max(36, size * 0.36));
  return (
    <Squishable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={selecting ? (picked ? 'unselect' : 'select') : strip ? 'open strip' : 'open photo'}
      style={[styles.cell, { width: size }, strip && styles.cellStrip, picked && styles.cellPicked]}
    >
      {strip ? (
        <>
          <StripFrame look={lookOf(item)} width={miniW} mini />
          <Text style={styles.tag}>4-cut</Text>
        </>
      ) : (
        <Image source={{ uri: item.uri }} style={styles.fill} resizeMode="cover" />
      )}
      {item.favorite && !selecting && <FavBadge style={styles.favBadge} />}
      {selecting && (
        <View style={[styles.check, picked && styles.checkOn]}>
          {picked && <Icon name="check" size={14} strokeWidth={3.4} color={color.white} />}
        </View>
      )}
    </Squishable>
  );
}

function Viewer(props: {
  item: GalleryItem;
  onClose: () => void;
  onShare: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onFavorite: () => void;
  onDecorate: () => void;
}) {
  const { item } = props;
  const insets = useSafeAreaInsets();
  const { gutter, width, height, wide } = useLayout();
  const reduced = useReducedMotion();
  const strip = item.type === 'strip';
  // 78% of the width, but never so tall that the buttons get pushed off a short phone
  const photoW = Math.min(width * 0.78 - gutter, (height - insets.top - insets.bottom - 240) * 0.75, 420);
  const pop = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    pop.value = withTiming(1, { duration: 600, easing: springEase });
  }, [pop]);
  const tilt = strip ? 0 : 1.5;
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value),
    transform: [
      { translateY: (1 - pop.value) * 40 },
      { rotate: `${-8 + (8 + tilt) * pop.value}deg` },
      { scale: 0.9 + 0.1 * pop.value },
    ],
  }));
  const info = `${filterById(item.filter).name}${strip ? ` · 4-cut · ${frameName(item.frame)}` : ''}`;

  return (
    <Animated.View
      entering={FadeIn.duration(300)}
      exiting={FadeOut.duration(200)}
      accessibilityViewIsModal
      style={[
        styles.viewer,
        { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16, paddingHorizontal: gutter },
      ]}
    >
      <View style={styles.vTop}>
        <IconButton icon="back" label="close" strokeWidth={2.6} onPress={props.onClose} />
        <View style={styles.flex}>
          <Text style={[type.heading, styles.plum]}>{whenOf(item.createdAt)}</Text>
          <Text style={[type.caption, styles.sub]} numberOfLines={1}>
            {info}
          </Text>
        </View>
        {!strip && !isGif(item) && (
          <IconButton icon="pencil" iconSize={20} label="decorate photo" onPress={props.onDecorate} />
        )}
        <FavButton on={!!item.favorite} onPress={props.onFavorite} />
      </View>
      <View style={styles.vBody}>
        <Animated.View style={popStyle}>
          {strip ? (
            <StripFrame look={lookOf(item)} width={wide ? 190 : Math.min(156, Math.max(124, width * 0.36))} />
          ) : (
            <View style={[styles.vPhoto, { width: photoW }]}>
              <Image source={{ uri: item.uri }} style={styles.fill} resizeMode="cover" />
            </View>
          )}
        </Animated.View>
      </View>
      <View style={styles.actions}>
        <PillButton
          label="download to my phone"
          icon={<Icon name="download" size={20} color={color.white} />}
          onPress={props.onDownload}
        />
        <View style={styles.two}>
          <PillButton
            variant="secondary"
            label="share"
            icon={<Icon name="share" size={20} />}
            onPress={props.onShare}
            style={styles.flex}
          />
          <PillButton
            variant="ghost"
            label="delete"
            icon={<Icon name="trash" size={20} />}
            onPress={props.onDelete}
            style={styles.flex}
          />
        </View>
      </View>
    </Animated.View>
  );
}

export default function Gallery() {
  const { gallery, removeItems, restoreItems, toggleFavorite, updateItem } = useApp();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { gutter, width, wide } = useLayout();
  const tummy = useTummy(gallery);
  const [openId, setOpenId] = useState<string | null>(null);
  /** ids waiting for the "delete?" answer */
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [sort, setSort] = useState<Sort>('newest');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [undo, setUndo] = useState<{ items: GalleryItem[]; key: number } | null>(null);
  const [editing, setEditing] = useState(false);

  const open = gallery.find((g) => g.id === openId) ?? null;
  // 3 across on a phone, as many ~170px cells as fit on a laptop
  const cols = wide ? Math.max(4, Math.floor((width - gutter * 2 + GAP) / (170 + GAP))) : 3;
  const cell = (width - gutter * 2 - GAP * (cols - 1)) / cols;

  const stopSelecting = () => {
    setSelecting(false);
    setPicked([]);
  };

  // android back closes the editor, the sheet, the viewer, select mode, then the screen
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (editing) setEditing(false);
        else if (confirm) setConfirm(null);
        else if (openId) setOpenId(null);
        else if (selecting) {
          setSelecting(false);
          setPicked([]);
        } else return false;
        return true;
      });
      return () => sub.remove();
    }, [editing, confirm, openId, selecting]),
  );

  // ---- search, filter, sort
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = gallery
    .filter((g) => {
      if (show === 'favorites' && !g.favorite) return false;
      if (show === 'photos' && g.type !== 'photo') return false;
      if (show === 'strips' && g.type !== 'strip') return false;
      if (!words.length) return true;
      const hay = haystack(g);
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => (sort === 'newest' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt));
  const filtering = show !== 'all' || words.length > 0;

  const today = shown.filter((g) => whenOf(g.createdAt) === 'today');
  const earlier = shown.filter((g) => whenOf(g.createdAt) !== 'today');
  const sections = (
    sort === 'newest'
      ? [
          { title: 'today', items: today },
          { title: 'earlier', items: earlier },
        ]
      : [
          { title: 'earlier', items: earlier },
          { title: 'today', items: today },
        ]
  ).filter((s) => s.items.length);

  // ---- single photo (viewer)
  const share = async () => {
    if (!open) return;
    const ok = await shareImage(open.uri, open.type === 'strip' ? 'strip' : 'photo').catch(() => false);
    // a strip that was never opened has no image yet; the strip screen makes it
    if (!ok) toast(open.type === 'strip' && !open.uri ? 'open it once to save it first ♡' : "can't share right now ♡");
  };

  const download = async () => {
    if (!open) return;
    const ok = await downloadImage(open.uri, open.type === 'strip' ? 'strip' : 'photo').catch(() => false);
    toast(
      ok
        ? 'downloaded ♡'
        : open.type === 'strip' && !open.uri
          ? 'open it once to save it first ♡'
          : "can't download right now ♡",
    );
  };

  // ---- many photos
  const downloadAll = async () => {
    const n = await downloadZip(gallery).catch(() => 0);
    toast(n ? `${n} ${n === 1 ? 'photo' : 'photos'} saved as a zip ♡` : 'nothing to download yet ♡');
  };

  const pickedItems = gallery.filter((g) => picked.includes(g.id));
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const allPicked = shown.length > 0 && shown.every((g) => picked.includes(g.id));

  const downloadPicked = async () => {
    const n = await downloadZip(pickedItems).catch(() => 0);
    toast(n ? `${n} saved as a zip ♡` : 'open those strips once to save them first ♡');
  };

  const sharePicked = async () => {
    const n = await shareMany(pickedItems).catch(() => 0);
    if (!n) toast("can't share right now ♡");
  };

  const favoritePicked = () => {
    const unheart = pickedItems.every((g) => g.favorite);
    pickedItems.forEach((g) => updateItem(g.id, { favorite: !unheart }));
    toast(unheart ? 'removed from favorites' : `${pickedItems.length} hearted ♡`);
    stopSelecting();
  };

  // ---- delete (with a few seconds to change your mind)
  const reallyDelete = () => {
    if (!confirm) return;
    const gone = removeItems(confirm);
    setConfirm(null);
    setOpenId(null);
    stopSelecting();
    sound.poof();
    setUndo({ items: gone, key: Date.now() });
  };

  const undoDelete = () => {
    if (!undo) return;
    restoreItems(undo.items);
    setUndo(null);
    toast('welcome back ♡');
  };

  const clearUndo = useCallback(() => setUndo(null), []);

  return (
    <View style={styles.flex}>
      <Animated.View entering={screenEnter} style={styles.flex}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + 12,
              paddingBottom: insets.bottom + (selecting ? 110 : undo ? 100 : 24),
              paddingHorizontal: gutter,
            },
            !gallery.length && styles.grow,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.bar}>
            <IconButton icon="back" label="back" strokeWidth={2.6} onPress={() => router.back()} />
            <Text style={[type.title, styles.plum, styles.flex]} accessibilityRole="header" numberOfLines={1}>
              {selecting ? `${picked.length} picked` : 'gallery'}
            </Text>
            {gallery.length > 0 &&
              (selecting ? (
                <>
                  <Chip
                    label={allPicked ? 'none' : 'all'}
                    onPress={() => setPicked(allPicked ? [] : shown.map((g) => g.id))}
                  />
                  <Chip label="cancel" onPress={stopSelecting} />
                </>
              ) : (
                <>
                  <Text style={styles.count}>{gallery.length} ♡</Text>
                  <IconButton icon="select" iconSize={20} label="select photos" onPress={() => setSelecting(true)} />
                  <IconButton icon="download" iconSize={20} label="download all" onPress={downloadAll} />
                </>
              ))}
          </View>

          {!gallery.length && <Empty />}

          {gallery.length > 0 && tummy.pct >= 0.7 && <StorageMochi gallery={gallery} onDownload={downloadAll} />}

          {gallery.length > 0 && (
            <>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="search filters, captions, dates"
                placeholderTextColor="#C9B2BE"
                selectionColor={color.pinkDeep}
                cursorColor={color.pinkDeep}
                accessibilityLabel="search gallery"
                style={styles.search}
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                style={styles.chipScroll}
              >
                {SHOWS.map((s) => (
                  <Chip key={s.id} label={s.label} on={show === s.id} onPress={() => setShow(s.id)} />
                ))}
                <Chip
                  label={sort === 'newest' ? 'newest first ↓' : 'oldest first ↑'}
                  onPress={() => setSort(sort === 'newest' ? 'oldest' : 'newest')}
                />
              </ScrollView>
            </>
          )}

          {gallery.length > 0 && !shown.length && (
            <View style={styles.none}>
              <Mochi size={90} mood="sleep" />
              <Text style={[type.heading, styles.plum, styles.center]}>nothing matches</Text>
              <Text style={[type.body, styles.sub, styles.center]}>try another word or filter ♡</Text>
              {filtering && (
                <PillButton
                  variant="ghost"
                  label="clear search"
                  onPress={() => {
                    setQuery('');
                    setShow('all');
                  }}
                  style={styles.noneBtn}
                />
              )}
            </View>
          )}

          {sections.map((s) => (
            <View key={s.title} style={styles.section}>
              <Text style={styles.secTitle}>{s.title}</Text>
              <View style={styles.grid}>
                {s.items.map((it) => (
                  <Cell
                    key={it.id}
                    item={it}
                    size={cell}
                    selecting={selecting}
                    picked={picked.includes(it.id)}
                    onPress={() => (selecting ? togglePick(it.id) : setOpenId(it.id))}
                  />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </Animated.View>

      {selecting && (
        <View style={[styles.selBar, { paddingBottom: insets.bottom + 10 }]}>
          <View style={styles.selInner}>
            {[
              { label: 'favorite', icon: 'select' as const, fav: true, onPress: favoritePicked },
              { label: 'download', icon: 'download' as const, onPress: downloadPicked },
              { label: 'share', icon: 'share' as const, onPress: sharePicked },
              { label: 'delete', icon: 'trash' as const, onPress: () => setConfirm(picked) },
            ].map((a) => (
              <Squishable
                key={a.label}
                disabled={!picked.length}
                onPress={a.onPress}
                accessibilityRole="button"
                accessibilityLabel={`${a.label} selected`}
                style={[styles.selBtn, !picked.length && styles.selBtnOff]}
              >
                {a.fav ? <FavBadge /> : <Icon name={a.icon} size={22} />}
                <Text style={styles.selText}>{a.label}</Text>
              </Squishable>
            ))}
          </View>
        </View>
      )}

      {undo && <UndoBar key={undo.key} count={undo.items.length} onUndo={undoDelete} onDone={clearUndo} />}

      {open && (
        <Viewer
          item={open}
          onClose={() => setOpenId(null)}
          onShare={share}
          onDownload={download}
          onDelete={() => setConfirm([open.id])}
          onFavorite={() => toggleFavorite(open.id)}
          onDecorate={() => (open.uri ? setEditing(true) : toast('open it once to save it first ♡'))}
        />
      )}

      {editing && open && (
        <Editor
          uri={open.uri}
          onCancel={() => setEditing(false)}
          onDone={(uri) => {
            updateItem(open.id, { uri });
            setEditing(false);
            toast('so cute! ✨');
          }}
        />
      )}

      {confirm && (
        <BottomSheet onClose={() => setConfirm(null)} label="confirm delete">
          <Mochi size={70} mood="sad" style={styles.sheetMochi} />
          <Text style={[type.heading, styles.plum, styles.center]}>
            {confirm.length === 1 ? 'delete this one?' : `delete ${confirm.length} photos?`}
          </Text>
          <Text style={[type.body, styles.sub, styles.center, styles.sheetBody]}>
            you can undo for a few seconds after
          </Text>
          <View style={styles.two}>
            <PillButton variant="ghost" label="keep it ♡" onPress={() => setConfirm(null)} style={styles.flex} />
            <PillButton
              label="delete"
              icon={<Icon name="trash" size={20} />}
              onPress={reallyDelete}
              style={styles.flex}
            />
          </View>
        </BottomSheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  fill: { width: '100%', height: '100%' },
  plum: { color: color.plum },
  sub: { color: color.plumSoft },
  center: { textAlign: 'center' },
  content: { gap: 12, backgroundColor: color.cream },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  count: {
    ...type.micro,
    fontSize: 12,
    lineHeight: 28,
    height: 28,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: color.pinkSoft,
    color: color.plum,
  },
  section: { gap: 12 },
  secTitle: { ...type.heading, fontSize: 16, lineHeight: 20, color: color.plumSoft, marginTop: 6, marginHorizontal: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  cell: {
    aspectRatio: 3 / 4,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: color.pinkSoft,
    boxShadow: shadow.soft,
  },
  cellStrip: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundImage: `linear-gradient(170deg, ${color.lavSoft}, #FFEFF6)`,
  },
  tag: {
    ...type.micro,
    fontSize: 10,
    lineHeight: 18,
    position: 'absolute',
    left: 6,
    bottom: 6,
    height: 18,
    paddingHorizontal: 7,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.92)',
    color: color.plum,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 40 },
  emptyArt: { width: 210, height: 170, alignItems: 'center', justifyContent: 'center' },
  emptyCloud: { position: 'absolute', left: 0, top: 72 },
  emptyMochi: { marginTop: -16 },
  zz: { ...type.heading, position: 'absolute', right: 30, top: 10, color: color.lavDeep },
  emptyBtn: { alignSelf: 'center', paddingHorizontal: 32, marginTop: 10 },
  viewer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(255,246,240,0.97)',
    gap: 14,
  },
  vTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vBody: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  vPhoto: { aspectRatio: 3 / 4, borderRadius: radius.card, overflow: 'hidden', boxShadow: shadow.lift },
  actions: { gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' },
  two: { flexDirection: 'row', gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' },
  sheetMochi: { alignSelf: 'center' },
  chip: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.white,
    boxShadow: shadow.soft,
  },
  chipOn: { backgroundColor: color.pink },
  chipText: { ...type.caption, fontSize: 14, color: color.plumSoft, includeFontPadding: false },
  chipTextOn: { color: color.plum },
  chips: { gap: 8, paddingRight: 8 },
  chipScroll: { flexGrow: 0, marginHorizontal: -2 },
  search: {
    height: 46,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: color.line,
    backgroundColor: color.white,
    paddingHorizontal: 18,
    ...type.body,
    lineHeight: undefined,
    color: color.plum,
  },
  none: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  noneBtn: { alignSelf: 'center', paddingHorizontal: 28, height: 48, marginTop: 6 },
  cellPicked: { boxShadow: `0px 0px 0px 3px ${color.pinkDeep}` },
  favBadge: { position: 'absolute', right: 6, top: 6 },
  check: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: color.white,
    backgroundColor: 'rgba(107,74,94,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: color.pinkDeep },
  selBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: 'rgba(255,246,240,0.96)',
    boxShadow: '0px -8px 24px rgba(107,74,94,0.12)',
  },
  selInner: { flexDirection: 'row', gap: 8, width: '100%', maxWidth: 480, alignSelf: 'center' },
  selBtn: {
    flex: 1,
    height: 60,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: color.white,
    boxShadow: shadow.soft,
  },
  selBtnOff: { opacity: 0.45 },
  selText: { ...type.micro, color: color.plum },
  sheetBody: { marginTop: -8 },
});
