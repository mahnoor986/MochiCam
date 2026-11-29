// admin dashboard: every account (name, email, when they joined, what they agreed to, how many photos) and, per
// person, their photos. only an account listed in the `admins` table can open this, and the database enforces that
// too: anyone else asking for another person's rows or files simply gets nothing back.
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Mochi } from '@/components/Mochi';
import { PillButton } from '@/components/PillButton';
import { screenEnter } from '@/components/Screen';
import { Squishable } from '@/components/Squishable';
import { faceById } from '@/lib/faces';
import { filterById } from '@/lib/filters';
import { PHOTO_BUCKET, supabase } from '@/lib/supabase';
import { color, radius, shadow, type, useLayout } from '@/theme';

type Person = {
  id: string;
  email: string;
  display_name: string;
  consent_version: string | null;
  consented_at: string | null;
  created_at: string;
  photos: number;
};

type PhotoRow = {
  id: string;
  kind: 'photo' | 'strip';
  filter: string;
  face: string | null;
  favorite: boolean;
  taken_at: string;
  image_path: string | null;
  shot_paths: string[];
};

const PAGE = 24;
const GAP = 8;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function PersonList({ onOpen }: { onOpen: (p: Person) => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: e } = await supabase
      .from('profiles')
      .select('id,email,display_name,consent_version,consented_at,created_at')
      .order('created_at', { ascending: false });
    if (e) {
      setError(e.message);
      return;
    }
    const counts = await Promise.all(
      (data ?? []).map((p) => supabase.from('photos').select('id', { count: 'exact', head: true }).eq('user_id', p.id)),
    );
    setError(null);
    setPeople((data ?? []).map((p, i) => ({ ...p, photos: counts[i].count ?? 0 })));
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  if (error) return <Text style={[type.body, styles.err]}>couldn&apos;t load accounts: {error}</Text>;
  if (!people) return <ActivityIndicator color={color.pinkDeep} style={styles.spin} />;

  const total = people.reduce((n, p) => n + p.photos, 0);
  return (
    <>
      <Text style={[type.caption, styles.sub]} accessibilityLiveRegion="polite">
        {people.length} {people.length === 1 ? 'account' : 'accounts'} · {total} {total === 1 ? 'photo' : 'photos'}
      </Text>
      {people.map((p) => (
        <Squishable
          key={p.id}
          onPress={() => onOpen(p)}
          accessibilityRole="button"
          accessibilityLabel={`open ${p.email}`}
        >
          <Card style={styles.person}>
            <View style={styles.flex}>
              <Text style={[type.heading, styles.plum]} numberOfLines={1}>
                {p.display_name || '(no name)'}
              </Text>
              <Text style={[type.caption, styles.sub]} numberOfLines={1}>
                {p.email}
              </Text>
              <Text style={[type.micro, styles.sub]}>
                joined {day(p.created_at)} · agreed {p.consented_at ? `${day(p.consented_at)} (v${p.consent_version})` : 'not recorded'}
              </Text>
            </View>
            <View style={styles.count}>
              <Text style={styles.countText}>{p.photos}</Text>
              <Text style={styles.countLabel}>photos</Text>
            </View>
          </Card>
        </Squishable>
      ))}
    </>
  );
}

function PersonPhotos({ person, onClose }: { person: Person; onClose: () => void }) {
  const { width, gutter, wide } = useLayout();
  const [rows, setRows] = useState<(PhotoRow & { url?: string })[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<(PhotoRow & { url?: string }) | null>(null);

  const cols = wide ? Math.max(4, Math.floor((width - gutter * 2 + GAP) / (170 + GAP))) : 3;
  const cell = (Math.min(width, 900) - gutter * 2 - GAP * (cols - 1)) / cols;

  const more = useCallback(async () => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase
      .from('photos')
      .select('id,kind,filter,face,favorite,taken_at,image_path,shot_paths')
      .eq('user_id', person.id)
      .order('taken_at', { ascending: false })
      .range(rows.length, rows.length + PAGE - 1);
    if (e) {
      setError(e.message);
      setBusy(false);
      return;
    }
    const page = (data ?? []) as PhotoRow[];
    // the bucket is private, so each image is shown through a short-lived signed link
    const paths = page.map((r) => r.image_path ?? r.shot_paths[0]).filter((x): x is string => !!x);
    const signed = paths.length ? await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600) : { data: [] };
    const urlOf = new Map<string, string>();
    for (const s of signed.data ?? []) if (s.path && s.signedUrl) urlOf.set(s.path, s.signedUrl);
    setRows((r) => [...r, ...page.map((p) => ({ ...p, url: urlOf.get(p.image_path ?? p.shot_paths[0] ?? '') }))]);
    if (page.length < PAGE) setDone(true);
    setBusy(false);
  }, [person.id, rows.length]);

  // load the first page once, as soon as the screen is up
  useEffect(() => {
    const t = setTimeout(more, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <View style={styles.bar}>
        <IconButton icon="back" label="back to accounts" strokeWidth={2.6} onPress={onClose} />
        <View style={styles.flex}>
          <Text style={[type.heading, styles.plum]} numberOfLines={1}>
            {person.display_name || '(no name)'}
          </Text>
          <Text style={[type.caption, styles.sub]} numberOfLines={1}>
            {person.email} · {person.photos} photos
          </Text>
        </View>
      </View>

      {error && <Text style={[type.body, styles.err]}>couldn&apos;t load photos: {error}</Text>}
      {!rows.length && done && (
        <View style={styles.none}>
          <Mochi size={90} mood="sleep" />
          <Text style={[type.body, styles.sub]}>no photos yet</Text>
        </View>
      )}

      <View style={styles.grid}>
        {rows.map((r) => (
          <Squishable
            key={r.id}
            onPress={() => setOpen(r)}
            accessibilityRole="button"
            accessibilityLabel={`open photo from ${when(r.taken_at)}`}
            style={[styles.cell, { width: cell }]}
          >
            {r.url ? <Image source={{ uri: r.url }} style={styles.fill} resizeMode="cover" /> : <View style={styles.fill} />}
            {r.kind === 'strip' && <Text style={styles.tag}>4-cut</Text>}
          </Squishable>
        ))}
      </View>

      {busy && <ActivityIndicator color={color.pinkDeep} style={styles.spin} />}
      {!done && !busy && rows.length > 0 && <PillButton variant="secondary" label="load more" onPress={more} />}

      {open && (
        <View style={styles.viewer}>
          <Squishable onPress={() => setOpen(null)} accessibilityRole="button" accessibilityLabel="close photo" style={styles.viewerBg}>
            <View style={styles.viewerBox}>
              {open.url && <Image source={{ uri: open.url }} style={styles.viewerImg} resizeMode="contain" />}
              <Text style={styles.viewerText}>
                {when(open.taken_at)} · {filterById(open.filter).name}
                {open.face ? ` · ${faceById(open.face).name}` : ''}
                {open.kind === 'strip' ? ' · 4-cut' : ''}
                {open.favorite ? ' · ♡' : ''}
              </Text>
              <Text style={styles.viewerHint}>tap anywhere to close</Text>
            </View>
          </Squishable>
        </View>
      )}
    </>
  );
}

export default function Admin() {
  const insets = useSafeAreaInsets();
  const { gutter } = useLayout();
  const [person, setPerson] = useState<Person | null>(null);

  return (
    <Animated.View entering={screenEnter} style={styles.flex}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28, paddingHorizontal: gutter },
        ]}
      >
        {person ? (
          <PersonPhotos person={person} onClose={() => setPerson(null)} />
        ) : (
          <>
            <View style={styles.bar}>
              <IconButton icon="back" label="back" strokeWidth={2.6} onPress={() => router.back()} />
              <Text style={[type.title, styles.plum, styles.flex]} accessibilityRole="header">
                admin ♡
              </Text>
            </View>
            <Text style={[type.caption, styles.sub]}>
              every account and the photos saved to it. everyone agreed to this when they signed up.
            </Text>
            <PersonList onOpen={setPerson} />
          </>
        )}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: color.cream },
  content: { gap: 12, backgroundColor: color.cream, width: '100%', maxWidth: 900, alignSelf: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  plum: { color: color.plum },
  sub: { color: color.plumSoft },
  err: { color: '#D6406F' },
  spin: { padding: 20 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  count: { alignItems: 'center', minWidth: 52, paddingVertical: 6, borderRadius: radius.md, backgroundColor: color.pinkSoft },
  countText: { ...type.heading, color: color.plum },
  countLabel: { ...type.micro, color: color.plumSoft },
  none: { alignItems: 'center', gap: 6, paddingVertical: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  cell: { aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: color.pinkSoft, boxShadow: shadow.soft },
  fill: { width: '100%', height: '100%' },
  tag: {
    ...type.micro,
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 7,
    height: 18,
    lineHeight: 18,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.92)',
    color: color.plum,
  },
  viewer: { position: 'fixed' as never, top: 0, right: 0, bottom: 0, left: 0, zIndex: 30 },
  viewerBg: { flex: 1, backgroundColor: 'rgba(58,42,53,0.88)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  viewerBox: { width: '100%', maxWidth: 560, gap: 10, alignItems: 'center' },
  viewerImg: { width: '100%', height: 520, borderRadius: radius.card },
  viewerText: { ...type.caption, color: color.white, textAlign: 'center' },
  viewerHint: { ...type.micro, color: 'rgba(255,255,255,0.6)' },
});
