// the booth: live preview + tint, top controls, filter chips, countdown → flash → capture → bake → save
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/BottomSheet';
import { Countdown } from '@/components/Countdown';
import { Editor } from '@/components/Editor';
import { FaceChip } from '@/components/FaceChip';
import { FaceOverlay, type FaceStatus } from '@/components/FaceOverlay';
import { CHIP_WIDTH, FilterChip } from '@/components/FilterChip';
import { FlashOverlay } from '@/components/FlashOverlay';
import { FLIP_IN_MS, FlipCover } from '@/components/FlipCover';
import { useHearts } from '@/components/FloatingHearts';
import { Heart } from '@/components/Heart';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/IconButton';
import { Mochi } from '@/components/Mochi';
import { MODE_LABEL } from '@/components/ModeToggle';
import { PillButton } from '@/components/PillButton';
import { ShutterButton } from '@/components/ShutterButton';
import { Squishable } from '@/components/Squishable';
import { useToast } from '@/components/Toast';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { bakePhoto } from '@/lib/bake';
import { composeCollage } from '@/lib/collage';
import { liveLandmarker, photoLandmarker } from '@/lib/faceTracker';
import { FACES } from '@/lib/faces';
import { newId } from '@/lib/files';
import { FILTERS, filterById, tintStyle } from '@/lib/filters';
import { encodeGif } from '@/lib/gif';
import { haptic } from '@/lib/haptics';
import { sound } from '@/lib/sound';
import { BOOTH_MODES, thumbOf } from '@/lib/storage';
import { useApp } from '@/state/AppState';
import { color, motion, radius, shadow, springEase, type, useLayout } from '@/theme';

const TIMERS = [3, 5, 10, 0];
const BURST_FRAMES = 6;
const MODE_ICON = { single: 'single', four: 'strip', grid: 'photos', wide: 'strip', burst: 'camera' } as const;

/** what's waiting on the "keep this one?" card */
type Review =
  | { kind: 'photo'; id: string; uri: string; filterId: string; faceId: string; gif?: boolean }
  | { kind: 'strip'; id: string; shots: string[]; filterId: string; faceId: string };
const CHIP_GAP = 6;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const nowMs = () => Date.now();

/** 4-cut progress dot: fills white and grows a little once its shot is taken */
function Dot({ on }: { on: boolean }) {
  const v = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    v.value = withTiming(on ? 1 : 0, { duration: 350, easing: springEase });
  }, [on, v]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.45 + 0.55 * Math.min(1, v.value),
    transform: [{ scale: 1 + 0.25 * v.value }],
  }));
  return <Animated.View style={[styles.dot, style]} />;
}

function NoCamera({ canAsk, ask }: { canAsk: boolean; ask: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.noCam, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
      <IconButton icon="close" label="close camera" strokeWidth={2.6} onPress={() => router.back()} />
      <View style={styles.noCamBody}>
        <Mochi size={120} mood="wink" bob />
        <Text style={[type.title, styles.center, { color: color.plum }]}>mochi needs the camera ♡</Text>
        <Text style={[type.body, styles.center, { color: color.plumSoft }]}>
          {canAsk
            ? 'tap below so we can snap your cutest moments'
            : 'the camera is blocked. tap the lock icon next to the web address, allow camera, then reload'}
        </Text>
      </View>
      {canAsk ? (
        <PillButton label="allow camera" onPress={ask} style={styles.noCamBtn} />
      ) : (
        <PillButton label="reload" onPress={() => location.reload()} style={styles.noCamBtn} />
      )}
    </View>
  );
}

export default function Camera() {
  const app = useApp();
  const toast = useToast();
  const hearts = useHearts();
  const insets = useSafeAreaInsets();
  const { gutter, wide } = useLayout();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const shutterRef = useRef<ComponentRef<typeof View>>(null);

  /** hearts float up from the top third of the shutter */
  const heartsFromShutter = (count?: number) =>
    shutterRef.current?.measureInWindow((x, y, w, h) => hearts({ x: x + w / 2, y: y + h * 0.3 }, count));

  const [focused, setFocused] = useState(true);
  const [ready, setReady] = useState(false);
  const [facing, setFacing] = useState<CameraType>('front');
  const [timer, setTimer] = useState(app.timer);
  const [flash, setFlash] = useState(false);
  const [filterId, setFilterId] = useState('strawberry');
  /** animal face filter ('none' = off) */
  const [faceId, setFaceId] = useState('none');
  const stageRef = useRef<ComponentRef<typeof View>>(null);
  const [faceStatus, setFaceStatus] = useState<FaceStatus>('off');
  const [busy, setBusy] = useState(false);
  const [cd, setCd] = useState<string | null>(null);
  const [shot, setShot] = useState(0);
  const [done, setDone] = useState(0);
  const [flips, setFlips] = useState(0);
  const flipping = useRef(false);
  const reduced = useReducedMotion();
  const [sheetH, setSheetH] = useState(260);
  /** the photo just taken, waiting for "save" or "toss" */
  const [review, setReview] = useState<Review | null>(null);
  const [editing, setEditing] = useState(false);

  // every capture run gets a token; leaving the screen bumps it, which cancels any countdown in flight
  const run = useRef(0);
  const alive = (t: number) => run.current === t;

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        run.current++;
        setFocused(false);
        setBusy(false);
        setCd(null);
        setDone(0);
        setReview(null);
        setEditing(false);
      };
    }, [setReview, setEditing]),
  );

  const filter = filterById(filterId);

  /** pick an animal face filter; the first time, the model loads in the background */
  const pickFace = (id: string) => {
    setFaceId(id);
    if (id === 'none') return;
    toast('warming up face magic… ✨', 1800);
    // live tracking first; the copy used for saved photos loads right after (one at a time keeps phones happy)
    liveLandmarker()
      .then(() => {
        toast('say cheese! face magic is on ♡', 1400);
        photoLandmarker().catch(() => {}); // if this fails, bakePhoto just skips the sticker
      })
      .catch((e) => {
        console.warn('[mochicam] face filters unavailable', e);
        setFaceId('none');
        toast("face filters can't run on this device ♡", 2600);
      });
  };
  /** four-shot modes: strip, grid and wide all take 4 pictures */
  const multi = app.mode === 'four' || app.mode === 'grid' || app.mode === 'wide';
  const dotCount = multi ? 4 : app.mode === 'burst' ? BURST_FRAMES : 0;
  const latest = app.gallery[0];

  async function countdown(sec: number, t: number) {
    for (let k = sec; k >= 1; k--) {
      if (!alive(t)) return false;
      setCd(String(k));
      haptic.tick();
      sound.tick(k === 1);
      await wait(motion.countdown.stepMs);
    }
    if (!alive(t)) return false;
    if (sec) {
      setCd('say cheese ♡');
      await wait(420);
    }
    setCd(null);
    return alive(t);
  }

  /** countdown → flash → shutter. null when the run was cancelled */
  async function snap(t: number) {
    if (!(await countdown(timer, t))) return null;
    setShot((n) => n + 1);
    sound.shutter();
    await wait(flash ? 260 : 160);
    if (!alive(t)) return null;
    return (await cam.current?.takePictureAsync({ quality: 0.92 })) ?? null;
  }

  async function bake(picUri: string, id: string) {
    return bakePhoto(picUri, filter.id, id, faceId);
  }

  async function captureSingle(t: number) {
    const pic = await snap(t);
    if (!pic) return;
    const id = newId();
    const uri = await bake(pic.uri, id);
    if (!alive(t)) return; // left the screen mid-capture: the photo is dropped, nothing was saved
    // nothing is saved yet: the review card asks first
    setReview({ kind: 'photo', id, uri, filterId: filter.id, faceId });
  }

  const photoItem = (id: string, uri: string, filterId: string, face: string, createdAt: number) => ({
    id,
    type: 'photo' as const,
    uri,
    filter: filterId,
    face: face === 'none' ? undefined : face,
    frame: null,
    caption: '',
    showDate: false,
    showCaption: false,
    createdAt,
  });

  /** single photo, collage or gif */
  function savePhoto() {
    if (review?.kind !== 'photo') return;
    app.addItem(photoItem(review.id, review.uri, review.filterId, review.faceId, nowMs()));
    setReview(null);
    sound.saved();
    haptic.saved();
    toast(review.gif ? 'gif saved to your gallery!' : 'saved to your gallery!');
    heartsFromShutter();
  }

  /** 4-cut: keep it as a strip, as four separate photos, or both */
  function keepStrip(option: 'strip' | 'photos' | 'both') {
    if (review?.kind !== 'strip') return;
    const { id, shots, filterId, faceId: face } = review;
    const now = nowMs();
    if (option !== 'strip') {
      // newest first in the gallery, so add the last shot first and shot 1 ends up on top
      for (let i = shots.length - 1; i >= 0; i--) app.addItem(photoItem(`${id}-${i + 1}`, shots[i], filterId, face, now - i));
    }
    if (option !== 'photos') {
      // the strip image itself is exported by the strip screen
      app.addItem({
        id,
        type: 'strip',
        uri: '',
        filter: filterId,
        face: face === 'none' ? undefined : face,
        frame: 'hearts',
        caption: `${app.name || 'bestie'}'s bestie day ♡`,
        showDate: true,
        showCaption: true,
        createdAt: now + 1,
        shots,
      });
    }
    setReview(null);
    sound.saved();
    haptic.saved();
    heartsFromShutter(16);
    if (option === 'photos') {
      toast('saved 4 photos!');
    } else {
      toast(option === 'both' ? 'saved both! ✨' : 'strip time! ✨');
      router.replace({ pathname: '/strip/[id]', params: { id } });
    }
  }

  function discardReview() {
    setReview(null);
    toast('tossed! try again ✨', 1400);
  }

  /** four shots, one every countdown; null when the run was cancelled */
  async function takeFour(t: number) {
    const id = newId();
    const shots: string[] = [];
    setDone(0);
    for (let i = 0; i < 4; i++) {
      const pic = await snap(t);
      if (!pic) return null; // cancelled
      shots.push(await bake(pic.uri, `${id}-${i + 1}`));
      setDone(i + 1);
      if (i < 3) {
        toast(`${i + 1}/4 · next pose! ✨`, 1100);
        await wait(900);
      }
    }
    return { id, shots };
  }

  async function captureSet(t: number) {
    const set = await takeFour(t);
    if (!set || !alive(t)) return;
    if (app.mode === 'four') {
      setReview({ kind: 'strip', id: set.id, shots: set.shots, filterId: filter.id, faceId });
      return;
    }
    toast('making your collage… ✨', 1500);
    const uri = await composeCollage(set.shots, app.mode === 'wide' ? 'wide' : 'grid', nowMs());
    if (alive(t)) setReview({ kind: 'photo', id: set.id, uri, filterId: filter.id, faceId });
  }

  /** burst: a quick run of frames after one countdown, turned into a looping gif */
  async function captureBurst(t: number) {
    if (!(await countdown(timer, t))) return;
    const id = newId();
    const frames: string[] = [];
    setDone(0);
    setShot((n) => n + 1);
    sound.shutter();
    for (let i = 0; i < BURST_FRAMES; i++) {
      const pic = await cam.current?.takePictureAsync({ quality: 0.7 });
      if (!alive(t) || !pic) return;
      frames.push(await bake(pic.uri, `${id}-${i + 1}`));
      setDone(i + 1);
      await wait(90);
    }
    toast('making your gif… ✨', 2500);
    const uri = await encodeGif(frames);
    if (alive(t)) setReview({ kind: 'photo', id, uri, filterId: filter.id, faceId, gif: true });
  }

  async function capture() {
    if (busy || !ready) return;
    haptic.tap();
    const t = ++run.current;
    setBusy(true);
    try {
      await (app.mode === 'single' ? captureSingle(t) : app.mode === 'burst' ? captureBurst(t) : captureSet(t));
    } catch (e) {
      console.warn('[mochicam] capture failed', e);
      if (alive(t)) toast('oops! try again ♡');
    } finally {
      if (alive(t)) {
        setBusy(false);
        setCd(null);
      }
    }
  }

  const flip = () => {
    if (busy || flipping.current) return;
    const next = facing === 'front' ? 'back' : 'front';
    toast(next === 'front' ? 'selfie camera' : 'back camera', 1200);
    if (reduced) {
      setFacing(next);
      return;
    }
    // switch once the cover is fully over the preview
    flipping.current = true;
    setFlips((n) => n + 1);
    setTimeout(() => {
      setFacing(next);
      flipping.current = false;
    }, FLIP_IN_MS);
  };
  const cycleTimer = () => {
    const next = TIMERS[(TIMERS.indexOf(timer) + 1) % TIMERS.length];
    setTimer(next);
    toast(next ? `${next} second timer` : 'timer off', 1200);
  };
  const toggleFlash = () => {
    setFlash(!flash);
    toast(flash ? 'flash off' : 'flash on ✨', 1200);
  };
  const toggleMode = () => {
    if (busy) return;
    const next = BOOTH_MODES[(BOOTH_MODES.indexOf(app.mode) + 1) % BOOTH_MODES.length];
    app.setMode(next);
    toast(`${MODE_LABEL[next]} mode ✨`, 1200);
  };

  if (perm && !perm.granted) {
    return (
      <>
        <StatusBar style="dark" />
        <NoCamera canAsk={perm.canAskAgain} ask={requestPerm} />
      </>
    );
  }

  const faceChips = FACES.map((f) => (
    <FaceChip key={f.id} face={f} selected={f.id === faceId} onPress={() => pickFace(f.id)} />
  ));

  const chips = FILTERS.map((f) => (
    <FilterChip key={f.id} filter={f} selected={f.id === filterId} onPress={() => setFilterId(f.id)} />
  ));

  return (
    <View style={[styles.screen, wide && styles.screenWide]}>
      <StatusBar style="light" />
      {/* phones: the preview fills the screen and the controls sheet floats over it; laptops: preview card + side panel */}
      <View ref={stageRef} style={wide ? styles.stage : StyleSheet.absoluteFill}>
        {perm?.granted && (
          <CameraView
            ref={cam}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mirror={facing === 'front'}
            flash={flash ? (facing === 'front' ? 'screen' : 'on') : 'off'}
            active={focused}
            animateShutter={false}
            onCameraReady={() => setReady(true)}
            onMountError={() => toast('the camera is shy… try again ♡')}
          />
        )}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, tintStyle(filter.previewTint ?? filter.tint)]} />
        <FaceOverlay faceId={faceId} stageRef={stageRef} active={focused && ready} onStatus={setFaceStatus} />
        <FlipCover flips={flips} />

        <View pointerEvents="none" style={[styles.guides, wide && styles.guidesWide]}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
        </View>

        <View style={[styles.top, { top: insets.top + 10, left: gutter, right: gutter }]}>
          <IconButton
            variant="glass"
            icon="close"
            label="close camera"
            strokeWidth={2.6}
            onPress={() => router.back()}
          />
          <View style={styles.topRight}>
            <IconButton variant="glass" icon="flip" label="flip camera" onPress={flip} />
            <IconButton
              variant="glass"
              icon="timer"
              label={`timer ${timer ? `${timer} seconds` : 'off'}`}
              tag={timer ? `${timer}s` : 'off'}
              onPress={cycleTimer}
            />
            <IconButton
              variant="glass"
              icon={flash ? 'flash' : 'flashOff'}
              label={flash ? 'flash on' : 'flash off'}
              onPress={toggleFlash}
            />
          </View>
        </View>

        <View style={[styles.modePill, { top: insets.top + 66 }]} pointerEvents="none">
          <Text style={styles.modePillText}>{MODE_LABEL[app.mode]}</Text>
          {dotCount > 0 && (
            <>
              <View style={styles.dots}>
                {Array.from({ length: dotCount }, (_, i) => (
                  <Dot key={i} on={i < done} />
                ))}
              </View>
              <Text style={styles.modePillText}>
                {done}/{dotCount}
              </Text>
            </>
          )}
        </View>

        {faceId !== 'none' && faceStatus !== 'off' && faceStatus !== 'found' && (
          <View style={[styles.modePill, styles.facePill, { top: insets.top + 106 }]} pointerEvents="none">
            <Text style={styles.modePillText} numberOfLines={1}>
              {faceStatus === 'loading'
                ? 'loading face magic… first time takes a bit'
                : faceStatus === 'error'
                  ? "face magic couldn't load, try reloading"
                  : 'looking for your face…'}
            </Text>
          </View>
        )}

        <Countdown value={cd} style={[StyleSheet.absoluteFill, { bottom: wide ? 0 : sheetH }]} />
        <FlashOverlay shot={shot} bright={flash} />
      </View>

      <View
        style={[wide ? styles.panel : styles.sheet, { paddingBottom: insets.bottom + 14 }]}
        onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}
      >
        <View style={styles.fName}>
          <Heart size={14} />
          <Animated.Text key={filter.id} entering={ZoomIn.duration(400).easing(springEase)} style={styles.fNameText}>
            {filter.name}
          </Animated.Text>
        </View>

        {wide ? (
          <View style={styles.chipGrid}>{faceChips}</View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.chips, { paddingHorizontal: gutter }]}
          >
            {faceChips}
          </ScrollView>
        )}

        {wide ? (
          <View style={styles.chipGrid}>{chips}</View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={CHIP_WIDTH + CHIP_GAP}
            decelerationRate="fast"
            contentContainerStyle={[styles.chips, { paddingHorizontal: gutter }]}
          >
            {chips}
          </ScrollView>
        )}

        <View style={[styles.shutterRow, { paddingHorizontal: gutter }]}>
          <View style={styles.side}>
            <Squishable
              onPress={() => router.push('/gallery')}
              accessibilityRole="button"
              accessibilityLabel="open gallery"
              style={styles.thumb}
            >
              {latest && (
                <Animated.View key={latest.id} entering={ZoomIn.duration(500).easing(springEase)} style={styles.fill}>
                  <Image source={{ uri: thumbOf(latest) }} style={styles.fill} />
                </Animated.View>
              )}
            </Squishable>
          </View>
          <View ref={shutterRef} collapsable={false}>
            <ShutterButton onPress={capture} busy={busy} disabled={!ready} />
          </View>
          <View style={[styles.side, styles.sideEnd]}>
            <Squishable
              onPress={toggleMode}
              accessibilityRole="button"
              accessibilityLabel="switch booth mode"
              style={styles.modeMini}
            >
              <Icon name={MODE_ICON[app.mode]} size={20} />
              <Text style={styles.modeMiniText}>{MODE_LABEL[app.mode]}</Text>
            </Squishable>
          </View>
        </View>
      </View>

      {/* tapping outside does nothing: a shot is only kept or tossed on purpose */}
      {review?.kind === 'photo' && (
        <BottomSheet onClose={() => {}} label="save this photo?">
          <Text style={[type.heading, styles.reviewTitle]}>{review.gif ? 'keep this loop? ♡' : 'keep this one? ♡'}</Text>
          <View style={styles.reviewPhoto}>
            <Image source={{ uri: review.uri }} style={styles.fill} resizeMode="contain" />
          </View>
          {!review.gif && (
            <PillButton variant="secondary" label="decorate ✨" onPress={() => setEditing(true)} style={styles.reviewBtn} />
          )}
          <View style={styles.reviewBtns}>
            <PillButton
              variant="ghost"
              label="toss it"
              icon={<Icon name="trash" size={20} />}
              onPress={discardReview}
              style={styles.fill1}
            />
            <PillButton
              label="save"
              icon={<Icon name="check" size={20} color={color.white} />}
              onPress={savePhoto}
              style={styles.fill1}
            />
          </View>
        </BottomSheet>
      )}

      {review?.kind === 'strip' && (
        <BottomSheet onClose={() => {}} label="keep this strip?">
          <Text style={[type.heading, styles.reviewTitle]}>keep these? ♡</Text>
          <View style={styles.reviewShots}>
            {review.shots.map((s, i) => (
              <Image key={i} source={{ uri: s }} style={styles.reviewShot} resizeMode="cover" />
            ))}
          </View>
          <PillButton label="keep as a strip" onPress={() => keepStrip('strip')} style={styles.reviewBtn} />
          <PillButton
            variant="secondary"
            label="keep as 4 photos"
            onPress={() => keepStrip('photos')}
            style={styles.reviewBtn}
          />
          <PillButton variant="secondary" label="keep both ✨" onPress={() => keepStrip('both')} style={styles.reviewBtn} />
          <PillButton
            variant="ghost"
            label="toss it"
            icon={<Icon name="trash" size={20} />}
            onPress={discardReview}
            style={styles.reviewBtn}
          />
        </BottomSheet>
      )}

      {editing && review?.kind === 'photo' && (
        <Editor
          uri={review.uri}
          onCancel={() => setEditing(false)}
          onDone={(uri) => {
            setReview({ ...review, uri });
            setEditing(false);
          }}
        />
      )}
    </View>
  );
}

const GUIDE = 28;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#3A2A35' },
  screenWide: { flexDirection: 'row', gap: 28, padding: 24, backgroundColor: color.cream },
  stage: {
    flex: 1,
    alignSelf: 'center',
    aspectRatio: 4 / 3, // webcams are landscape
    borderRadius: radius.sheet,
    overflow: 'hidden',
    backgroundColor: '#3A2A35',
  },
  guidesWide: { left: '22%', right: '22%', top: '14%', bottom: '14%' },
  panel: {
    width: 380,
    alignSelf: 'center',
    paddingTop: 20,
    paddingBottom: 20,
    gap: 12,
    borderRadius: radius.sheet,
    backgroundColor: color.white,
    boxShadow: shadow.soft,
  },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  fill: { width: '100%', height: '100%' },
  center: { textAlign: 'center' },
  reviewTitle: { textAlign: 'center', color: color.plum },
  reviewPhoto: {
    alignSelf: 'center',
    width: '100%',
    height: 230,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: color.pinkSoft,
  },
  reviewShots: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  reviewShot: { flex: 1, maxWidth: 84, aspectRatio: 3 / 4, borderRadius: radius.sm },
  reviewBtn: { height: 52 },
  reviewBtns: { flexDirection: 'row', gap: 12, width: '100%' },
  fill1: { flex: 1 },
  noCam: { flex: 1, backgroundColor: color.cream, paddingHorizontal: 20, gap: 16 },
  noCamBtn: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  noCamBody: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  guides: { position: 'absolute', left: '12%', right: '12%', top: '21%', bottom: '38%' },
  corner: { position: 'absolute', width: GUIDE, height: GUIDE, borderColor: 'rgba(255,255,255,0.85)' },
  tl: { left: 0, top: 0, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: 16 },
  tr: { right: 0, top: 0, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 16 },
  bl: { left: 0, bottom: 0, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 16 },
  br: { right: 0, bottom: 0, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 16 },
  top: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topRight: { flexDirection: 'row', gap: 10 },
  modePill: {
    position: 'absolute',
    alignSelf: 'center',
    height: 32,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.24)',
    backgroundImage: 'linear-gradient(160deg, rgba(255,255,255,0.36), rgba(255,255,255,0.14))',
    boxShadow: 'inset 0px 0px 0px 1px rgba(255,255,255,0.4), 0px 2px 10px rgba(58,42,53,0.18)',
  },
  facePill: { maxWidth: '92%' },
  modePillText: { ...type.heading, fontSize: 14, lineHeight: 18, color: color.white, includeFontPadding: false },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.white },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    gap: 6,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    backgroundColor: 'rgba(255,246,240,0.95)',
    boxShadow: '0px -10px 30px rgba(107,74,94,0.14)',
  },
  fName: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  fNameText: { ...type.heading, fontSize: 15, lineHeight: 20, color: color.plum },
  chips: { gap: CHIP_GAP, paddingTop: 4, paddingBottom: 8 },
  shutterRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 4 },
  side: { flex: 1, alignItems: 'flex-start' },
  sideEnd: { alignItems: 'flex-end' },
  thumb: {
    width: 50,
    height: 50,
    borderRadius: 15,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: color.white,
    backgroundColor: color.pinkSoft,
    boxShadow: shadow.soft,
  },
  modeMini: {
    height: 44,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: radius.pill,
    backgroundColor: color.white,
    boxShadow: shadow.soft,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modeMiniText: { ...type.heading, fontSize: 15, lineHeight: 18, color: color.plum, includeFontPadding: false },
});
