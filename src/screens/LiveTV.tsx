import {useQuery} from '@tanstack/react-query';
import React, {useMemo, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  TextInput,
  ToastAndroid,
  View,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {SafeAreaView} from 'react-native-safe-area-context';
import AppText from '../components/ui/Text';
import {TVFocusable, TVFocusGuide} from '../components/tv';
import {validateProviderUrl} from '../lib/sandbox/urlGuard';
import {fetchLiveTVCatalog} from '../lib/liveTV/catalog';
import {getEpgForChannel} from '../lib/liveTV/epg';
import {liveTVStorage} from '../lib/liveTV/storage';
import type {EpgProgramme, LiveTVChannel} from '../lib/liveTV/types';
import {useM3Colors} from '../theme/M3PaletteContext';

type FilterType = 'country' | 'category' | 'language';
type ViewMode = 'all' | 'favorites' | 'recent';

const formatTime = (timestamp: number): string =>
  new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp);

const LiveTV = ({navigation}: any) => {
  const colors = useM3Colors();
  const catalog = useQuery({
    queryKey: ['live-tv-catalog'],
    queryFn: fetchLiveTVCatalog,
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<ViewMode>('all');
  const [countryFilter, setCountryFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [filterPicker, setFilterPicker] = useState<FilterType | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<LiveTVChannel | null>(
    null,
  );
  const [favorites, setFavorites] = useState(() => liveTVStorage.getFavorites());
  const [recent, setRecent] = useState(() => liveTVStorage.getRecent());
  const [programmes, setProgrammes] = useState<EpgProgramme[]>([]);
  const [epgLoading, setEpgLoading] = useState(false);
  const [epgLoaded, setEpgLoaded] = useState(false);

  const channels = catalog.data?.channels || [];
  const filterOptions = useMemo(() => {
    const countries = new Map<string, string>();
    const categories = new Map<string, string>();
    const languages = new Map<string, string>();
    channels.forEach(channel => {
      if (channel.countryCode) {
        countries.set(channel.countryCode, channel.countryName);
      }
      channel.categoryIds.forEach((id, index) =>
        categories.set(id, channel.categories[index] || id),
      );
      channel.languageCodes.forEach((code, index) =>
        languages.set(code, channel.languages[index] || code),
      );
    });
    return {
      country: [...countries].map(([value, label]) => ({value, label})),
      category: [...categories].map(([value, label]) => ({value, label})),
      language: [...languages].map(([value, label]) => ({value, label})),
    };
  }, [channels]);

  const visibleChannels = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const favoriteSet = new Set(favorites);
    const recentOrder = new Map(recent.map((id, index) => [id, index]));
    const results = channels.filter(channel => {
      if (mode === 'favorites' && !favoriteSet.has(channel.id)) {
        return false;
      }
      if (mode === 'recent' && !recentOrder.has(channel.id)) {
        return false;
      }
      if (countryFilter && channel.countryCode !== countryFilter) {
        return false;
      }
      if (categoryFilter && !channel.categoryIds.includes(categoryFilter)) {
        return false;
      }
      if (languageFilter && !channel.languageCodes.includes(languageFilter)) {
        return false;
      }
      return (
        !query ||
        channel.name.toLocaleLowerCase().includes(query) ||
        channel.countryName.toLocaleLowerCase().includes(query) ||
        channel.categories.some(value =>
          value.toLocaleLowerCase().includes(query),
        ) ||
        channel.languages.some(value => value.toLocaleLowerCase().includes(query))
      );
    });

    if (mode === 'recent') {
      results.sort(
        (left, right) =>
          (recentOrder.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
          (recentOrder.get(right.id) ?? Number.MAX_SAFE_INTEGER),
      );
    }
    return results;
  }, [
    categoryFilter,
    channels,
    countryFilter,
    favorites,
    languageFilter,
    mode,
    recent,
    search,
  ]);

  const toggleFavorite = (channel: LiveTVChannel) => {
    setFavorites(liveTVStorage.toggleFavorite(channel.id));
  };

  const selectChannel = (channel: LiveTVChannel) => {
    setSelectedChannel(channel);
    setProgrammes([]);
    setEpgLoaded(false);
  };

  const loadEpg = async () => {
    if (!selectedChannel?.epgId) {
      setEpgLoaded(true);
      return;
    }
    setEpgLoading(true);
    try {
      setProgrammes(
        await getEpgForChannel(
          selectedChannel.epgId,
          catalog.data?.epgUrls || [],
        ),
      );
      setEpgLoaded(true);
    } catch (error) {
      ToastAndroid.show(
        error instanceof Error ? error.message : 'Could not load the guide',
        ToastAndroid.LONG,
      );
      setEpgLoaded(true);
    } finally {
      setEpgLoading(false);
    }
  };

  const playChannel = (channel: LiveTVChannel) => {
    const stream = channel.streams.find(item => item.verified);
    if (!stream) {
      ToastAndroid.show(
        'In-app playback rights have not been confirmed for this stream',
        ToastAndroid.SHORT,
      );
      return;
    }
    setRecent(liveTVStorage.recordRecent(channel.id));
    setSelectedChannel(null);
    navigation.getParent()?.navigate('Player', {
      linkIndex: 0,
      episodeList: [{id: channel.id, title: channel.name, link: stream.url}],
      type: 'movie',
      primaryTitle: channel.name,
      secondaryTitle: channel.countryName,
      poster: {
        logo: channel.logo,
        poster: channel.logo,
        background: channel.logo,
      },
      liveChannel: true,
    });
  };

  const openOfficialSite = async (channel: LiveTVChannel) => {
    if (!channel.website) {
      ToastAndroid.show('No safe official website is available', ToastAndroid.SHORT);
      return;
    }
    try {
      const website = validateProviderUrl(channel.website);
      if (website.protocol !== 'https:') {
        throw new Error('Official website must use HTTPS');
      }
      await Linking.openURL(website.toString());
    } catch {
      ToastAndroid.show('Could not open the broadcaster website', ToastAndroid.SHORT);
    }
  };

  const activeFilterValue =
    filterPicker === 'country'
      ? countryFilter
      : filterPicker === 'category'
        ? categoryFilter
        : languageFilter;
  const activeFilterOptions = filterPicker ? filterOptions[filterPicker] : [];
  const activeFilterLabel = filterPicker
    ? filterPicker[0].toUpperCase() + filterPicker.slice(1)
    : '';
  const selectedVerifiedStream = selectedChannel?.streams.find(
    item => item.verified,
  );
  const nowProgramme = programmes.find(
    programme => programme.start <= Date.now() && programme.stop > Date.now(),
  );
  const nextProgramme = programmes.find(programme => programme.start > Date.now());

  const setFilter = (value: string) => {
    if (filterPicker === 'country') {
      setCountryFilter(value);
    } else if (filterPicker === 'category') {
      setCategoryFilter(value);
    } else if (filterPicker === 'language') {
      setLanguageFilter(value);
    }
    setFilterPicker(null);
  };

  const renderChannel = ({item}: {item: LiveTVChannel}) => {
    const verified = item.streams.some(stream => stream.verified);
    return (
      <View style={{paddingHorizontal: 16, paddingVertical: 4}}>
        <TVFocusable
          onPress={() => selectChannel(item)}
          borderRadius={18}
          focusScale={1.01}
          showFocusBorder
          style={{
            alignItems: 'center',
            backgroundColor: colors.surfaceContainerLow,
            borderRadius: 18,
            flexDirection: 'row',
            minHeight: 78,
            padding: 12,
          }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.surfaceContainerHighest,
              borderRadius: 12,
              height: 52,
              justifyContent: 'center',
              marginRight: 12,
              overflow: 'hidden',
              width: 64,
            }}>
            {item.logo ? (
              <Image
                source={{uri: item.logo}}
                resizeMode="contain"
                style={{height: '100%', width: '100%'}}
              />
            ) : (
              <MaterialCommunityIcons
                name="television"
                size={27}
                color={colors.onSurfaceVariant}
              />
            )}
          </View>
          <View style={{flex: 1, minWidth: 0}}>
            <AppText
              numberOfLines={1}
              role="bodyLargeEmphasized"
              style={{color: colors.onSurface}}>
              {item.name}
            </AppText>
            <AppText
              numberOfLines={1}
              role="bodySmall"
              style={{color: colors.onSurfaceVariant, marginTop: 3}}>
              {[item.countryName, item.categories[0], item.languages[0]]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            <AppText
              role="labelSmall"
              style={{
                color: verified ? colors.primary : colors.onSurfaceVariant,
                marginTop: 4,
              }}>
              {verified ? 'Playback rights reviewed' : 'Playback rights unconfirmed'}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              favorites.includes(item.id)
                ? `Remove ${item.name} from favorites`
                : `Add ${item.name} to favorites`
            }
            hitSlop={10}
            onPress={event => {
              event.stopPropagation();
              toggleFavorite(item);
            }}
            style={{padding: 8}}>
            <MaterialCommunityIcons
              name={
                favorites.includes(item.id)
                  ? 'heart'
                  : 'heart-outline'
              }
              size={23}
              color={
                favorites.includes(item.id)
                  ? colors.primary
                  : colors.onSurfaceVariant
              }
            />
          </Pressable>
        </TVFocusable>
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={{backgroundColor: colors.background, flex: 1}}>
      <TVFocusGuide autoFocus={true} style={{flex: 1}}>
        <View style={{paddingHorizontal: 18, paddingTop: 12}}>
          <AppText
            role="headlineLargeEmphasized"
            style={{color: colors.onBackground}}>
            Live TV
          </AppText>
          <AppText
            role="bodySmall"
            style={{color: colors.onSurfaceVariant, marginTop: 4}}>
            Public channel directory. Playback stays disabled unless broadcaster rights are confirmed.
          </AppText>
          <TextInput
            accessibilityLabel="Search live TV channels"
            onChangeText={setSearch}
            placeholder="Search channels"
            placeholderTextColor={colors.onSurfaceVariant}
            returnKeyType="search"
            style={{
              backgroundColor: colors.surfaceContainerLow,
              borderColor: colors.outlineVariant,
              borderRadius: 16,
              borderWidth: 1,
              color: colors.onSurface,
              fontSize: 16,
              marginTop: 14,
              paddingHorizontal: 16,
              paddingVertical: 12,
            }}
            value={search}
          />

          <View style={{flexDirection: 'row', gap: 8, marginTop: 12}}>
            {(
              [
                ['all', 'All'],
                ['favorites', 'Favorites'],
                ['recent', 'Recently watched'],
              ] as [ViewMode, string][]
            ).map(([value, label]) => (
              <TVFocusable
                key={value}
                onPress={() => setMode(value)}
                borderRadius={18}
                style={{
                  backgroundColor:
                    mode === value
                      ? colors.secondaryContainer
                      : colors.surfaceContainerLow,
                  borderRadius: 18,
                  paddingHorizontal: 13,
                  paddingVertical: 9,
                }}>
                <AppText
                  role="labelLarge"
                  style={{
                    color:
                      mode === value
                        ? colors.onSecondaryContainer
                        : colors.onSurfaceVariant,
                  }}>
                  {label}
                </AppText>
              </TVFocusable>
            ))}
          </View>

          <View style={{flexDirection: 'row', gap: 8, marginTop: 10}}>
            {(
              [
                ['country', countryFilter],
                ['category', categoryFilter],
                ['language', languageFilter],
              ] as [FilterType, string][]
            ).map(([type, selected]) => {
              const label =
                selected &&
                filterOptions[type].find(option => option.value === selected)
                  ?.label;
              return (
                <TVFocusable
                  key={type}
                  onPress={() => setFilterPicker(type)}
                  borderRadius={16}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.surfaceContainerLow,
                    borderColor: colors.outlineVariant,
                    borderRadius: 16,
                    borderWidth: 1,
                    flexDirection: 'row',
                    paddingHorizontal: 11,
                    paddingVertical: 8,
                  }}>
                  <AppText
                    role="labelMedium"
                    style={{color: colors.onSurfaceVariant}}>
                    {label || type[0].toUpperCase() + type.slice(1)}
                  </AppText>
                  <MaterialCommunityIcons
                    name="chevron-down"
                    size={16}
                    color={colors.onSurfaceVariant}
                  />
                </TVFocusable>
              );
            })}
          </View>

          {catalog.data?.warnings.map(warning => (
            <AppText
              key={warning}
              role="labelSmall"
              style={{color: colors.tertiary, marginTop: 8}}>
              {warning}
            </AppText>
          ))}
        </View>

        {catalog.isLoading ? (
          <View style={{alignItems: 'center', flex: 1, justifyContent: 'center'}}>
            <ActivityIndicator color={colors.primary} size="large" />
            <AppText
              role="bodyMedium"
              style={{color: colors.onSurfaceVariant, marginTop: 12}}>
              Loading public channels…
            </AppText>
          </View>
        ) : catalog.isError ? (
          <View style={{alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24}}>
            <MaterialCommunityIcons
              name="wifi-alert"
              size={38}
              color={colors.error}
            />
            <AppText
              role="bodyLarge"
              style={{color: colors.onSurface, marginTop: 12, textAlign: 'center'}}>
              {catalog.error instanceof Error
                ? catalog.error.message
                : 'The Live TV catalogue could not be loaded'}
            </AppText>
            <TVFocusable
              onPress={() => catalog.refetch()}
              borderRadius={16}
              style={{
                backgroundColor: colors.primary,
                borderRadius: 16,
                marginTop: 16,
                paddingHorizontal: 18,
                paddingVertical: 11,
              }}>
              <AppText role="labelLarge" style={{color: colors.onPrimary}}>
                Retry
              </AppText>
            </TVFocusable>
          </View>
        ) : (
          <FlatList
            data={visibleChannels}
            keyExtractor={item => item.id}
            renderItem={renderChannel}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{paddingTop: 8, paddingBottom: 26}}
            ListEmptyComponent={
              <View style={{alignItems: 'center', padding: 36}}>
                <AppText
                  role="bodyLarge"
                  style={{color: colors.onSurfaceVariant, textAlign: 'center'}}>
                  {mode === 'favorites'
                    ? 'No favorite channels yet'
                    : mode === 'recent'
                      ? 'No recently watched channels'
                      : 'No channels match these filters'}
                </AppText>
              </View>
            }
          />
        )}
      </TVFocusGuide>

      <Modal
        visible={Boolean(filterPicker)}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterPicker(null)}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(0,0,0,0.62)',
            flex: 1,
            justifyContent: 'center',
            padding: 24,
          }}>
          <View
            style={{
              backgroundColor: colors.surfaceContainer,
              borderRadius: 22,
              maxHeight: '78%',
              maxWidth: 500,
              padding: 18,
              width: '100%',
            }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
              }}>
              <AppText role="titleLarge" style={{color: colors.onSurface}}>
                {activeFilterLabel} filter
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close filter"
                onPress={() => setFilterPicker(null)}
                style={{padding: 8}}>
                <MaterialCommunityIcons
                  name="close"
                  size={22}
                  color={colors.onSurfaceVariant}
                />
              </Pressable>
            </View>
            <FlatList
              data={[
                {
                  value: '',
                  label:
                    filterPicker === 'country'
                      ? 'All countries'
                      : filterPicker === 'category'
                        ? 'All categories'
                        : 'All languages',
                },
                ...activeFilterOptions,
              ]}
              keyExtractor={item => item.value || 'all'}
              renderItem={({item}) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFilter(item.value)}
                  style={{
                    alignItems: 'center',
                    borderBottomColor: colors.outlineVariant,
                    borderBottomWidth: 0.5,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: 13,
                  }}>
                  <AppText role="bodyLarge" style={{color: colors.onSurface}}>
                    {item.label}
                  </AppText>
                  {activeFilterValue === item.value ? (
                    <MaterialCommunityIcons
                      name="check"
                      size={20}
                      color={colors.primary}
                    />
                  ) : null}
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(selectedChannel)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedChannel(null)}>
        <View
          style={{
            backgroundColor: 'rgba(0,0,0,0.68)',
            flex: 1,
            justifyContent: 'flex-end',
          }}>
          <View
            style={{
              backgroundColor: colors.surfaceContainer,
              borderTopLeftRadius: 26,
              borderTopRightRadius: 26,
              maxHeight: '88%',
              padding: 22,
            }}>
            {selectedChannel ? (
              <>
                <View style={{alignItems: 'center', flexDirection: 'row'}}>
                  {selectedChannel.logo ? (
                    <Image
                      source={{uri: selectedChannel.logo}}
                      resizeMode="contain"
                      style={{
                        backgroundColor: colors.surfaceContainerHighest,
                        borderRadius: 12,
                        height: 56,
                        marginRight: 14,
                        width: 68,
                      }}
                    />
                  ) : (
                    <MaterialCommunityIcons
                      name="television"
                      size={42}
                      color={colors.primary}
                      style={{marginRight: 14}}
                    />
                  )}
                  <View style={{flex: 1}}>
                    <AppText
                      role="headlineSmall"
                      style={{color: colors.onSurface}}>
                      {selectedChannel.name}
                    </AppText>
                    <AppText
                      role="bodySmall"
                      style={{color: colors.onSurfaceVariant, marginTop: 3}}>
                      {[selectedChannel.countryName, ...selectedChannel.languages]
                        .filter(Boolean)
                        .join(' · ')}
                    </AppText>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      favorites.includes(selectedChannel.id)
                        ? 'Remove from favorites'
                        : 'Add to favorites'
                    }
                    onPress={() => toggleFavorite(selectedChannel)}
                    style={{padding: 8}}>
                    <MaterialCommunityIcons
                      name={
                        favorites.includes(selectedChannel.id)
                          ? 'heart'
                          : 'heart-outline'
                      }
                      size={24}
                      color={colors.primary}
                    />
                  </Pressable>
                </View>

                <AppText
                  role="bodySmall"
                  style={{
                    color: selectedVerifiedStream
                      ? colors.primary
                      : colors.tertiary,
                    lineHeight: 19,
                    marginTop: 16,
                  }}>
                  {selectedVerifiedStream
                    ? 'This public stream was individually reviewed for source and network reachability. Android playback still needs device testing.'
                    : 'This playlist entry has not been reviewed by 9wolf. Playback is disabled until its public source and authorization are verified.'}
                </AppText>

                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: 7,
                    marginTop: 13,
                  }}>
                  {selectedChannel.categories.map(category => (
                    <View
                      key={category}
                      style={{
                        backgroundColor: colors.secondaryContainer,
                        borderRadius: 14,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                      }}>
                      <AppText
                        role="labelSmall"
                        style={{color: colors.onSecondaryContainer}}>
                        {category}
                      </AppText>
                    </View>
                  ))}
                </View>

                <View style={{marginTop: 20}}>
                  <View
                    style={{
                      alignItems: 'center',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}>
                    <AppText role="titleMedium" style={{color: colors.onSurface}}>
                      Programme guide
                    </AppText>
                    {!epgLoaded ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={epgLoading}
                        onPress={loadEpg}
                        style={{padding: 6}}>
                        {epgLoading ? (
                          <ActivityIndicator color={colors.primary} />
                        ) : (
                          <AppText
                            role="labelLarge"
                            style={{color: colors.primary}}>
                            Load guide
                          </AppText>
                        )}
                      </Pressable>
                    ) : null}
                  </View>
                  {epgLoaded && nowProgramme ? (
                    <ProgrammeRow
                      label="Now"
                      programme={nowProgramme}
                      colors={colors}
                    />
                  ) : null}
                  {epgLoaded && nextProgramme ? (
                    <ProgrammeRow
                      label="Next"
                      programme={nextProgramme}
                      colors={colors}
                    />
                  ) : null}
                  {epgLoaded && !nowProgramme && !nextProgramme ? (
                    <AppText
                      role="bodySmall"
                      style={{color: colors.onSurfaceVariant, marginTop: 8}}>
                      No current guide data is available for this channel.
                    </AppText>
                  ) : null}
                </View>

                <View style={{flexDirection: 'row', gap: 10, marginTop: 22}}>
                  {selectedChannel.website ? (
                    <TVFocusable
                      onPress={() => openOfficialSite(selectedChannel)}
                      borderRadius={16}
                      style={{
                        alignItems: 'center',
                        backgroundColor: colors.surfaceContainerHighest,
                        borderRadius: 16,
                        flex: 1,
                        justifyContent: 'center',
                        padding: 13,
                      }}>
                      <AppText role="labelLarge" style={{color: colors.onSurface}}>
                        Official site
                      </AppText>
                    </TVFocusable>
                  ) : null}
                  <TVFocusable
                    onPress={() => playChannel(selectedChannel)}
                    disabled={!selectedVerifiedStream}
                    borderRadius={16}
                    style={{
                      alignItems: 'center',
                      backgroundColor: selectedVerifiedStream
                        ? colors.primary
                        : colors.surfaceContainerHighest,
                      borderRadius: 16,
                      flex: 1,
                      justifyContent: 'center',
                      opacity: selectedVerifiedStream ? 1 : 0.65,
                      padding: 13,
                    }}>
                    <AppText
                      role="labelLarge"
                      style={{
                        color: selectedVerifiedStream
                          ? colors.onPrimary
                          : colors.onSurfaceVariant,
                      }}>
                      {selectedVerifiedStream ? 'Play channel' : 'Rights unconfirmed'}
                    </AppText>
                  </TVFocusable>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedChannel(null)}
                  style={{alignItems: 'center', padding: 12, marginTop: 6}}>
                  <AppText
                    role="labelLarge"
                    style={{color: colors.onSurfaceVariant}}>
                    Close
                  </AppText>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const ProgrammeRow = ({
  label,
  programme,
  colors,
}: {
  label: string;
  programme: EpgProgramme;
  colors: ReturnType<typeof useM3Colors>;
}) => (
  <View style={{marginTop: 8}}>
    <AppText role="labelMedium" style={{color: colors.primary}}>
      {label} · {formatTime(programme.start)}–{formatTime(programme.stop)}
    </AppText>
    <AppText
      role="bodyLargeEmphasized"
      style={{color: colors.onSurface, marginTop: 2}}>
      {programme.title}
    </AppText>
    {programme.description ? (
      <AppText
        numberOfLines={3}
        role="bodySmall"
        style={{color: colors.onSurfaceVariant, lineHeight: 19, marginTop: 2}}>
        {programme.description}
      </AppText>
    ) : null}
  </View>
);

export default LiveTV;
