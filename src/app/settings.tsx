// settings: name, default booth mode + timer, sound, mochi's tummy (storage), backup and clear-all
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/BottomSheet';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/IconButton';
import { Mochi } from '@/components/Mochi';
import { MODE_HINT, ModeToggle } from '@/components/ModeToggle';
import { PillButton } from '@/components/PillButton';
import { screenEnter } from '@/components/Screen';
import { Squishable } from '@/components/Squishable';
import { StorageMochi } from '@/components/StorageMochi';
import { Switch } from '@/components/Switch';
import { useToast } from '@/components/Toast';
import { sound } from '@/lib/sound';
import { downloadZip } from '@/lib/zip';
import { useApp } from '@/state/AppState';
import { useAuth } from '@/state/AuthState';
import { color, radius, shadow, type, useLayout } from '@/theme';

const TIMERS = [3, 5, 10, 0];

export default function Settings() {
  const app = useApp();
  const auth = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { gutter } = useLayout();
  const [confirmClear, setConfirmClear] = useState(false);

  const s = app.sync;
  const backupLine =
    s.state === 'off'
      ? 'cloud backup is off in this build'
      : s.state === 'syncing'
        ? `saving to your account… ${s.pending} to go`
        : s.state === 'error' && s.reason === 'limit'
          ? 'your account is full, delete some photos to make room for new ones'
          : s.state === 'error'
            ? "can't reach your account right now, i'll keep trying"
          : s.pending > 0
            ? `${s.pending} waiting to be saved`
            : 'all your photos are safely saved ✓';

  const backup = async () => {
    const n = await downloadZip(app.gallery).catch(() => 0);
    toast(n ? `${n} ${n === 1 ? 'photo' : 'photos'} saved as a zip ♡` : 'nothing to download yet ♡');
  };

  const clearAll = () => {
    app.clearGallery();
    setConfirmClear(false);
    sound.poof();
    toast('all clean! ✨');
  };

  return (
    <View style={styles.flex}>
      <Animated.View entering={screenEnter} style={styles.flex}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28, paddingHorizontal: gutter },
          ]}
        >
          <View style={styles.bar}>
            <IconButton icon="back" label="back" strokeWidth={2.6} onPress={() => router.back()} />
            <Text style={[type.title, styles.plum, styles.flex]} accessibilityRole="header">
              settings
            </Text>
          </View>

          <Card style={styles.card}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={[type.heading, styles.plum]}>your name</Text>
                <Text style={[type.body, styles.sub]} numberOfLines={1}>
                  {app.name || 'bestie'}
                </Text>
              </View>
              <IconButton
                icon="pencil"
                iconSize={20}
                label="change your name"
                onPress={() => router.push({ pathname: '/name', params: { edit: '1' } })}
              />
            </View>
          </Card>

          <Card style={styles.card}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={[type.heading, styles.plum]}>your account</Text>
                <Text style={[type.caption, styles.sub]} numberOfLines={1}>
                  {auth.user?.email}
                </Text>
              </View>
              <IconButton icon="flip" iconSize={20} label="save to my account now" onPress={app.syncNow} />
            </View>
            <Text style={[type.caption, styles.sub]} accessibilityLiveRegion="polite">
              {backupLine}
            </Text>
            <View style={styles.two}>
              {auth.isAdmin && (
                <PillButton
                  variant="secondary"
                  label="admin"
                  onPress={() => router.push('/admin')}
                  style={styles.flex}
                />
              )}
              <PillButton
                variant="ghost"
                label="sign out"
                onPress={() => {
                  auth.signOut().catch(() => {});
                }}
                style={styles.flex}
              />
            </View>
          </Card>

          <Card style={styles.card}>
            <View style={styles.row}>
              <Text style={[type.heading, styles.plum]}>booth mode</Text>
              <Text style={[type.caption, styles.sub]}>{MODE_HINT[app.mode]}</Text>
            </View>
            <ModeToggle value={app.mode} onChange={app.setMode} />
          </Card>

          <Card style={styles.card}>
            <View style={styles.row}>
              <Text style={[type.heading, styles.plum]}>countdown</Text>
              <Text style={[type.caption, styles.sub]}>{app.timer ? `${app.timer} seconds` : 'off'}</Text>
            </View>
            <View style={styles.opts}>
              {TIMERS.map((t) => (
                <Squishable
                  key={t}
                  onPress={() => app.setTimer(t)}
                  accessibilityRole="button"
                  accessibilityLabel={t ? `${t} second countdown` : 'no countdown'}
                  accessibilityState={{ selected: app.timer === t }}
                  style={[styles.opt, app.timer === t && styles.optOn]}
                >
                  <Text style={[styles.optText, app.timer === t && styles.optTextOn]}>{t ? `${t}s` : 'off'}</Text>
                </Squishable>
              ))}
            </View>
          </Card>

          <Card style={styles.card}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={[type.heading, styles.plum]}>sounds</Text>
                <Text style={[type.caption, styles.sub]}>shutter click, countdown beeps, save chime</Text>
              </View>
              <Switch
                value={app.sound}
                onChange={(v) => {
                  app.setSound(v);
                  if (v) sound.saved();
                }}
                label="sounds"
              />
            </View>
          </Card>

          <StorageMochi gallery={app.gallery} onDownload={backup} />

          <View style={styles.two}>
            <PillButton
              variant="secondary"
              label="backup"
              icon={<Icon name="download" size={20} />}
              onPress={backup}
              style={styles.flex}
            />
            <PillButton
              variant="ghost"
              label="clear all"
              icon={<Icon name="trash" size={20} />}
              disabled={!app.gallery.length}
              onPress={() => setConfirmClear(true)}
              style={styles.flex}
            />
          </View>

          <Text style={[type.caption, styles.sub, styles.center]}>
            your photos are saved to your private account, so they follow you to any device you sign in on ♡
          </Text>
        </ScrollView>
      </Animated.View>

      {confirmClear && (
        <BottomSheet onClose={() => setConfirmClear(false)} label="confirm clear all">
          <Mochi size={70} mood="sad" style={styles.sheetMochi} />
          <Text style={[type.heading, styles.plum, styles.center]}>clear every photo?</Text>
          <Text style={[type.body, styles.sub, styles.center]}>
            this removes them from this device and from your account. download a backup first if you want to keep them
          </Text>
          <View style={styles.two}>
            <PillButton variant="ghost" label="keep them ♡" onPress={() => setConfirmClear(false)} style={styles.flex} />
            <PillButton label="clear all" icon={<Icon name="trash" size={20} />} onPress={clearAll} style={styles.flex} />
          </View>
        </BottomSheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: 14, backgroundColor: color.cream, width: '100%', maxWidth: 560, alignSelf: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  plum: { color: color.plum },
  sub: { color: color.plumSoft },
  center: { textAlign: 'center' },
  card: { paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  opts: { flexDirection: 'row', gap: 8 },
  opt: {
    flex: 1,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.pinkSoft,
  },
  optOn: { backgroundColor: color.white, boxShadow: `${shadow.soft}, inset 0px 0px 0px 2px ${color.pinkDeep}` },
  optText: { ...type.heading, fontSize: 17, lineHeight: 20, color: color.plumSoft, includeFontPadding: false },
  optTextOn: { color: color.plum },
  two: { flexDirection: 'row', gap: 12, width: '100%' },
  sheetMochi: { alignSelf: 'center' },
});
