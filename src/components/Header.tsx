import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  UIManager,
  useWindowDimensions,
  View
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { FONT_BODY, WEIGHT_EMPHASIS } from '../theme/typography';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type ScreenType =
  | 'home'
  | 'classes'
  | 'game'
  | 'flipit'
  | 'fruitmania'
  | 'quizmasters'
  | 'videos'
  | 'myjourney'
  | 'analytics'
  | 'profile'
  | 'messenger'
  | 'assignments'
  | 'coursedetail'
  | 'community'
  | 'generateactivity'
  | 'notification';

// 👇 GLOBAL SEARCH CONFIGURATION
interface SearchFeature {
  id: string;
  title: string;
  screen: ScreenType;
  icon: string;
  keywords: string[];
}

const GLOBAL_SEARCH_FEATURES: SearchFeature[] = [
  { id: 'home', title: 'Home Dashboard', screen: 'home', icon: 'view-dashboard-outline', keywords: ['home', 'dash', 'main', 'overview'] },
  { id: 'classes', title: 'My Classes', screen: 'classes', icon: 'human-male-board', keywords: ['class', 'course', 'subject', 'enrolled'] },
  { id: 'assignments', title: 'Assignments', screen: 'assignments', icon: 'clipboard-text-clock-outline', keywords: ['assign', 'task', 'homework', 'submission', 'ass'] },
  { id: 'games', title: 'Game Hub', screen: 'game', icon: 'gamepad-variant-outline', keywords: ['game', 'play', 'fun', 'quiz', 'flip', 'fruit'] },
  { id: 'videos', title: 'Video Library', screen: 'videos', icon: 'youtube', keywords: ['video', 'watch', 'tutorial', 'lesson'] },
  { id: 'messenger', title: 'Messenger', screen: 'messenger', icon: 'message-text-outline', keywords: ['mess', 'chat', 'talk', 'dm', 'pc', 'message'] },
  { id: 'community', title: 'Community Feed', screen: 'community', icon: 'forum-outline', keywords: ['comm', 'post', 'feed', 'social', 'forum'] },
  { id: 'analytics', title: 'Analytics & Stats', screen: 'analytics', icon: 'chart-bar', keywords: ['ana', 'stats', 'data', 'progress', 'score'] },
  { id: 'profile', title: 'My Profile', screen: 'profile', icon: 'account-circle-outline', keywords: ['prof', 'user', 'me', 'settings', 'account'] },
   { id: 'myjourney', title: 'My Journey', screen: 'myjourney', icon: 'map-marker-path', keywords: ['journey', 'grades', 'record', 'academic'] },
  { id: 'notifications', title: 'Notifications', screen: 'notification', icon: 'bell-outline', keywords: ['notif', 'alert', 'bell', 'update'] },
];

interface HeaderProps {
  isLargeScreen: boolean;
  activeScreen?: ScreenType;
  onNavigate?: (screen: ScreenType) => void;
  onSearchChange?: (query: string) => void;
  notificationCount?: number;
  onMenuPress?: () => void;
  onNotificationPress?: () => void;
  messengerUnreadCount?: number; 
  resetSearchKey?: number;
  // 👇 NEW: tapping the logo navigates to the public Landing Page
  onLogoPress?: () => void;
}

// 👇 NEW: logo mark that plays a quick "orbiting arcs converge" burst
// animation every time it's pressed, then settles back to a static logo.
// Built with plain Animated transforms/opacity (no extra deps) so it
// works the same on native and web.
type AnimatedLogoProps = {
  size: number;
  source: any;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: any;
};

const AnimatedLogo: React.FC<AnimatedLogoProps> = ({
  size,
  source,
  onPress,
  disabled,
  accessibilityLabel,
  style,
}) => {
  const logoScale = useRef(new Animated.Value(1)).current;
  const ringScale = useRef(new Animated.Value(0)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const ringRotateA = useRef(new Animated.Value(0)).current;
  const ringRotateB = useRef(new Animated.Value(0)).current;

  const handlePress = () => {
    // Reset in case a previous animation is still finishing.
    ringScale.setValue(0);
    ringOpacity.setValue(0);
    ringRotateA.setValue(0);
    ringRotateB.setValue(0);
    logoScale.setValue(0.85);

    Animated.parallel([
      Animated.sequence([
        Animated.timing(ringOpacity, {
          toValue: 1,
          duration: 100,
          useNativeDriver: true,
        }),
        Animated.timing(ringOpacity, {
          toValue: 0,
          duration: 320,
          delay: 140,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(ringScale, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(ringRotateA, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(ringRotateB, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(60),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 4,
          tension: 140,
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    onPress?.();
  };

  const ringSize = size * 1.9;
  const innerRingSize = ringSize * 0.72;

  const spinA = ringRotateA.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '260deg'],
  });
  const spinB = ringRotateB.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-300deg'],
  });

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.7}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={style}
    >
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        {/* Outer arc — brand dark red */}
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderWidth: 2,
            borderColor: 'transparent',
            borderTopColor: '#8B0000',
            borderRightColor: '#8B0000',
            opacity: ringOpacity,
            transform: [{ scale: ringScale }, { rotate: spinA }],
          }}
        />
        {/* Inner arc — soft dark red, spins the opposite way */}
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: innerRingSize,
            height: innerRingSize,
            borderRadius: innerRingSize / 2,
            borderWidth: 2,
            borderColor: 'transparent',
            borderBottomColor: '#C57F7F',
            borderLeftColor: '#C57F7F',
            opacity: ringOpacity,
            transform: [{ scale: ringScale }, { rotate: spinB }],
          }}
        />

        <Animated.Image
          source={source}
          style={{
            width: size,
            height: size,
            resizeMode: 'contain',
            transform: [{ scale: logoScale }],
          }}
        />
      </View>
    </TouchableOpacity>
  );
};

const Header: React.FC<HeaderProps> = ({
  isLargeScreen: propIsLargeScreen,
  activeScreen = 'home',
  onNavigate,
  onSearchChange,
  notificationCount = 0,
  messengerUnreadCount = 0, 
  onMenuPress,
  onNotificationPress,
  resetSearchKey,
  onLogoPress,
}) => {
  const { width } = useWindowDimensions();

  const isVerySmall = width < 360;
  const isSmallPhone = width < 420;
  const isPhone = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const isLargeScreenLocal = width >= 1024;

  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredNav, setHoveredNav] = useState<ScreenType | null>(null);
  const [isBellHovered, setIsBellHovered] = useState(false);

  // 👇 focus tracking for the mobile expanded search input, so it gets
  // the same highlighted-border focus behavior as other inputs in the app
  // (e.g. SignIn.tsx).
  const [isMobileSearchFocused, setIsMobileSearchFocused] = useState(false);

  // 👇 NEW STATE FOR CONTEXTUAL RESULTS
  const [searchResults, setSearchResults] = useState<SearchFeature[]>([]);
  const searchInputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (resetSearchKey === undefined) return;
    setSearchQuery('');
    setSearchResults([]);
  }, [resetSearchKey]);

  const responsiveSize = (mobile: number, tablet: number, desktopMax: number) => {
    if (isVerySmall) return mobile * 0.9;
    if (isSmallPhone) return mobile;
    if (isPhone) return mobile + ((tablet - mobile) * (width - 420)) / (768 - 420);
    if (isTablet) return tablet;
    return Math.min(tablet + ((desktopMax - tablet) * (width - 1024)) / 1000, desktopMax);
  };

  // 👇 UPDATED: bumped the mobile-tier logo size (40 → 52) so the logo
  // reads clearly larger than the mobile nav icons, matching the same
  // visual relationship the logo has vs. nav icons on large screens.
  const logoSize = responsiveSize(52, 52, 64);
  const navIconSize = responsiveSize(22, 28, 34);
  const mobileNavIconSize = responsiveSize(24, 28, 30);
  const searchIconSize = responsiveSize(18, 22, 26);
  const fontSizeSearch = responsiveSize(14, 16, 17);
  const paddingHorizontal = isVerySmall ? 12 : isPhone ? 16 : isTablet ? 24 : 32;

  const toggleSearch = (expand: boolean) => {
    if (Platform.OS === 'android') {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setIsSearchExpanded(expand);
    if (!expand) {
      setSearchQuery('');
      setSearchResults([]);
      Keyboard.dismiss();
    } else {
      setTimeout(() => searchInputRef.current?.focus(), 100);
    }
  };

  // 👇 UNIFIED SEARCH HANDLER
  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    
    // 1. VIDEOS: each new YouTube search uses up the (small, daily) YouTube quota,
    // so DON'T search while the user is still typing. The search runs when they
    // press Enter / tap the search icon (handleSearchSubmit below). Clearing the
    // box goes straight back to the suggested videos, which are cached (free).
    if (activeScreen === 'videos') {
      if (text.trim() === '') onSearchChange?.('');
      return;
    }

    // 2. MESSENGER: Pass through for local conversation filtering (e.g. "PC")
    if (activeScreen === 'messenger') {
      onSearchChange?.(text);
      return;
    }

    // 3. CLASSES: Handled by parent via onSearchChange (filters enrolled courses)
    if (activeScreen === 'classes') {
       onSearchChange?.(text);
       return;
    }

    if (activeScreen === 'assignments') {
       onSearchChange?.(text);
       return;
    }

    if (activeScreen === 'community') {
       onSearchChange?.(text);
       return;
    }

    // 4. HOME & GAMES: Global Quick Actions Logic
    const isGlobalSearchScreen = 
        activeScreen === 'home' || 
        activeScreen === 'game' || 
        activeScreen === 'flipit' || 
        activeScreen === 'fruitmania' || 
        activeScreen === 'quizmasters' ||
    
        activeScreen === 'profile' ||
        activeScreen === 'myjourney' ||
        activeScreen === 'analytics';
            

    if (isGlobalSearchScreen) {
      if (text.trim().length === 0) {
        setSearchResults([]);
        return;
      }
      const lowerText = text.toLowerCase();
      const filtered = GLOBAL_SEARCH_FEATURES.filter((feature) => {
        return (
          feature.title.toLowerCase().includes(lowerText) ||
          feature.keywords.some((k) => k.includes(lowerText))
        );
      });
      setSearchResults(filtered);
    }
  };

  // 👇 SUBMIT (Enter / search icon). Only the Videos screen needs it: it sends the
  // finished search text to the parent so ONE YouTube search is made.
  const handleSearchSubmit = () => {
    if (activeScreen !== 'videos') return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return; // ignore accidental one-letter searches
    onSearchChange?.(trimmed);
    Keyboard.dismiss();
  };

  // 👇 HANDLE QUICK ACTION CLICK
  const handleSuggestionPress = (screen: ScreenType) => {
    setSearchQuery('');
    setSearchResults([]);
    setIsSearchExpanded(false);
    Keyboard.dismiss();
    onNavigate?.(screen);
  };

  const getIconColor = (
    screen:
      | 'home'
      | 'classes'
      | 'game'
      | 'videos'
      | 'myjourney'
      | 'analytics'
      | 'profile'
      | 'messenger'
      | 'community'
      | 'generateactivity'
      | 'notification'
  ) => {
    const isGameGroupActive =
      screen === 'game' &&
      (activeScreen === 'game' ||
        activeScreen === 'flipit' ||
        activeScreen === 'fruitmania' ||
        activeScreen === 'quizmasters');

    return activeScreen === screen || isGameGroupActive ? '#8B0000' : '#65676B';
  };

  const isActive = (
    screen:
      | 'home'
      | 'classes'
      | 'game'
      | 'videos'
      | 'myjourney'
      | 'analytics'
      | 'profile'
      | 'messenger'
      | 'community'
      | 'generateactivity'
      | 'notification'
  ) => {
    if (screen === 'game') {
      return (
        activeScreen === 'game' ||
        activeScreen === 'flipit' ||
        activeScreen === 'fruitmania' ||
        activeScreen === 'quizmasters'
      );
    }

    return activeScreen === screen;
  };

  const navScreens: Array<'home' | 'classes' | 'game' | 'videos' | 'messenger'> = [
    'home',
    'classes',
    'game',
    'videos',
    'messenger',
  ];

  const getSearchPlaceholder = () => {
    if (activeScreen === 'videos') return isPhone ? 'Search videos' : 'Search Videos (press Enter)';
    if (isPhone) return 'Search';

    if (
      activeScreen === 'game' ||
      activeScreen === 'flipit' ||
      activeScreen === 'fruitmania' ||
      activeScreen === 'quizmasters' ||
      activeScreen === 'profile' ||      // ✅ Added
      activeScreen === 'myjourney' ||    // ✅ Added
      activeScreen === 'analytics'
    ) {
      return 'Search features or games...';
    }

  if (activeScreen === 'messenger') return 'Filter conversations (e.g. PC)';
  if (activeScreen === 'classes') return 'Search enrolled classes';
  if (activeScreen === 'assignments') return 'Search assignments';
  if (activeScreen === 'community') return 'Search posts';

    return 'Search ParseClass...';
  };

  const getNavLabel = (screen: ScreenType) => {
    switch (screen) {
      case 'home':
        return 'Home';
      case 'classes':
        return 'Classes';
      case 'game':
        return 'Game';
      case 'videos':
        return 'Videos';
      case 'messenger':
        return 'Messages';
      case 'notification':
        return 'Notifications';
      case 'analytics':
        return 'Analytics';
      default:
        return screen;
    }
  };

  // 👇 shared icon renderer — used by BOTH the desktop nav buttons and the
  // mobile fixed-size nav items (mirrors TeacherHeader's renderNavIcon).
  const renderNavIcon = (
    screen: 'home' | 'classes' | 'game' | 'videos' | 'messenger',
    size: number
  ) => {
    if (screen === 'classes') {
      return (
        <MaterialCommunityIcons
          name="human-male-board"
          size={size}
          color={getIconColor(screen)}
        />
      );
    }

    if (screen === 'messenger') {
      return (
        <View>
          <MaterialCommunityIcons
            name="message-text-outline"
            size={size}
            color={getIconColor(screen)}
          />
          {/* 👇 Show badge if messengerUnreadCount > 0 */}
          {messengerUnreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {messengerUnreadCount > 99 ? '99+' : `${messengerUnreadCount}`}
              </Text>
            </View>
          )}
        </View>
      );
    }

    if (screen === 'home') {
      return (
        <Ionicons
          name="home"
          size={size}
          color={getIconColor(screen)}
        />
      );
    }

    if (screen === 'game') {
      return (
        <Ionicons
          name="game-controller"
          size={size}
          color={getIconColor(screen)}
        />
      );
    }

    return (
      <MaterialCommunityIcons
        name="youtube"
        size={size}
        color={getIconColor(screen)}
      />
    );
  };

  // 👇 UPDATED: Facebook-style active indicator — a colored underline bar
  // beneath the icon (same #8B0000 as the active icon color) instead of a
  // background tint. The nav button itself now uses generous horizontal
  // padding like Facebook's desktop tabs. (Desktop/tablet only.)
  const renderNavButton = (
    screen: 'home' | 'classes' | 'game' | 'videos' | 'messenger',
    size: number,
    extraStyle?: object
  ) => (
    <View key={screen} style={styles.navItemWrapper}>
      <Pressable
        style={(state: any) => [
          styles.navBtn,
          state.hovered && !isActive(screen) && styles.navBtnHover,
          extraStyle,
        ]}
        onPress={() => {
          toggleSearch(false);
          onNavigate?.(screen);
        }}
        onHoverIn={() => {
          if (Platform.OS === 'web') {
            setHoveredNav(screen);
          }
        }}
        onHoverOut={() => {
          if (Platform.OS === 'web') {
            setHoveredNav(null);
          }
        }}
      >
        {renderNavIcon(screen, size)}
        {isActive(screen) && <View style={styles.activeUnderline} />}
      </Pressable>

      {Platform.OS === 'web' && hoveredNav === screen && (
        <View style={styles.tooltip}>
          <Text style={styles.tooltipText}>{getNavLabel(screen)}</Text>
        </View>
      )}
    </View>
  );

  const displayNotificationCount = notificationCount > 99 ? '99+' : `${notificationCount}`;

  // 👇 RENDER GLOBAL SEARCH RESULTS DROPDOWN
const renderSearchResults = () => {
  // ✅ Include profile, analytics, and myjourney
  const isGlobalSearchScreen = 
      activeScreen === 'home' || 
      activeScreen === 'game' || 
      activeScreen === 'flipit' || 
      activeScreen === 'fruitmania' || 
      activeScreen === 'quizmasters' ||
      activeScreen === 'profile' ||    // ✅ Added
      activeScreen === 'analytics' ||  // ✅ Added
      activeScreen === 'myjourney';    // ✅ Added

  if (!isGlobalSearchScreen || searchResults.length === 0 || searchQuery.length === 0) return null;

  return (
    <View style={[styles.searchResultsContainer, isPhone && styles.searchResultsMobile]}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {searchResults.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={styles.searchResultItem}
            onPress={() => handleSuggestionPress(item.screen)}
            activeOpacity={0.7}
          >
            <View style={styles.resultIconBox}>
              <MaterialCommunityIcons name={item.icon as any} size={20} color="#8B0000" />
            </View>
            <View style={styles.resultContent}>
              <Text style={styles.resultTitle}>{item.title}</Text>
              <Text style={styles.resultSubtitle}>Quick Action • Go to {item.title}</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color="#CCC" />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

  if (isPhone) {
    return (
      <TouchableWithoutFeedback
        onPress={() => {
          if (isSearchExpanded) {
            toggleSearch(false);
            Keyboard.dismiss();
          }
        }}
      >
        <View style={{ backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: '#EEE', zIndex: 100 }}>
          <View
            style={[
              styles.headerContainer,
              { paddingHorizontal, height: isVerySmall ? 64 : 72 },
            ]}
          >
            <View style={styles.mobileLeftSection}>
              <TouchableOpacity
                style={styles.menuBtn}
                onPress={onMenuPress}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons name="menu" size={24} color="#000" />
              </TouchableOpacity>

              <AnimatedLogo
                size={logoSize}
                source={require('../../assets/images/logo.png')}
                onPress={onLogoPress}
                disabled={!onLogoPress}
                accessibilityLabel="Go to landing page"
                style={{ marginRight: isVerySmall ? 8 : 10 }}
              />
            </View>

            {!isSearchExpanded ? (
              // Search Icon Button (Not Expanded - Image 1)
              <TouchableOpacity
                style={[
                  styles.navBtn,
                  { padding: 8, marginLeft: 'auto', marginRight: 4 },
                ]}
                onPress={() => toggleSearch(true)}
                activeOpacity={0.7}
              >
                <MaterialCommunityIcons 
                  name="magnify" 
                  size={navIconSize} 
                  color="#000" 
                />
              </TouchableOpacity>
            ) : (
              // Expanded Search Bar (Image 2)
              <View
                style={[
                  styles.expandedSearchContainer,
                  {
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: '#FFF',
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 8,
                    zIndex: 1000,
                  },
                ]}
              >
                {/* Back Arrow */}
                <TouchableOpacity
                  style={{ padding: 8, marginRight: 8 }}
                  onPress={() => toggleSearch(false)}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons 
                    name="arrow-left" 
                    size={24} 
                    color="#000" 
                  />
                </TouchableOpacity>

                {/* Search Input */}
                <View
                  style={[
                    styles.expandedSearchInput,
                    {
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: '#F1F1F1',
                      borderRadius: 14,
                      paddingHorizontal: 12,
                      height: 40,
                      marginRight: 8,
                    },
                    // 👇 same highlighted-border focus behavior as other
                    // inputs in the app (e.g. SignIn.tsx inputWrapperFocused)
                    isMobileSearchFocused && styles.expandedSearchInputFocused,
                  ]}
                >
                  <TextInput
                    ref={searchInputRef}
                    autoFocus
                    placeholder="Search"
                    placeholderTextColor="#888"
                    value={searchQuery}
                    onChangeText={handleSearchChange}
                    onSubmitEditing={handleSearchSubmit}
                    onFocus={() => setIsMobileSearchFocused(true)}
                    onBlur={() => setIsMobileSearchFocused(false)}
                    style={[
                      styles.expandedSearchTextInput,
                      {
                        flex: 1,
                        fontSize: 16,
                        color: '#000',
                        paddingVertical: 8,
                      },
                    ]}
                    returnKeyType="search"
                  />
                  {searchQuery.length > 0 && (
                    <TouchableOpacity
                      onPress={() => {
                        setSearchQuery('');
                        setSearchResults([]);
                        searchInputRef.current?.focus();
                      }}
                      style={{ padding: 4 }}
                    >
                      <MaterialCommunityIcons name="close-circle" size={20} color="#888" />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Search Button */}
                <TouchableOpacity
                  style={{ padding: 8 }}
                  onPress={() => {
                    if (searchQuery.trim()) {
                      if (activeScreen === 'videos') {
                        handleSearchSubmit();
                      } else {
                        Keyboard.dismiss();
                      }
                    }
                  }}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons 
                    name="magnify" 
                    size={24} 
                    color={searchQuery.trim() ? '#8B0000' : '#888'} 
                  />
                </TouchableOpacity>
              </View>
            )}

            {/* 👇 Mobile Messenger Icon with Badge */}
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => {
                toggleSearch(false);
                onNavigate?.('messenger');
              }}
            >
              <View>
                <MaterialCommunityIcons
                  name="message-text-outline"
                  size={navIconSize}
                  color={getIconColor('messenger')}
                />
                {messengerUnreadCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {messengerUnreadCount > 99 ? '99+' : `${messengerUnreadCount}`}
                    </Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => {
                toggleSearch(false);
                onNotificationPress?.();
              }}
            >
              <View>
                <MaterialCommunityIcons
                  name="bell"
                  size={navIconSize}
                  color={getIconColor('notification')}
                />
                {notificationCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{displayNotificationCount}</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          </View>

          {/* Mobile Search Results Dropdown */}
          {isSearchExpanded && renderSearchResults()}

          {/* 👇 UPDATED: fixed-size mobileNavItem buttons in a
              space-around row — matches TeacherHeader's mobile nav row
              exactly (padding, spacing, and icon box size). */}
          <View style={[styles.mobileNavRow, { paddingHorizontal }]}>
            {navScreens.slice(0, 4).map((screen) => {
              const active = isActive(screen);
              return (
                <Pressable
                  key={screen}
                  style={styles.mobileNavItem}
                  onPress={() => {
                    toggleSearch(false);
                    onNavigate?.(screen);
                  }}
                >
                  {renderNavIcon(screen, mobileNavIconSize)}
                  {active && <View style={styles.activeUnderline} />}
                </Pressable>
              );
            })}
          </View>
        </View>
      </TouchableWithoutFeedback>
    );
  }

  return (
    <View
      style={[styles.headerContainer, { paddingHorizontal, height: isTablet ? 72 : 80, zIndex: 100 }]}
    >
      <View style={[styles.leftSection, { flex: isLargeScreenLocal ? 0.3 : 0.4, position: 'relative' }]}>
        <AnimatedLogo
          size={logoSize}
          source={require('../../assets/images/logo.png')}
          onPress={onLogoPress}
          disabled={!onLogoPress}
          accessibilityLabel="Go to landing page"
          style={{ marginRight: isTablet ? 14 : 18 }}
        />

        {/* 👇 UPDATED: Facebook-style flat gray search pill — no border,
            slightly shorter height, gray placeholder text to match. */}
        <View
          style={[
            styles.searchBar,
            {
              flex: 1,
              maxWidth: isLargeScreenLocal ? 420 : isTablet ? 340 : '100%',
              height: isTablet ? 40 : 44,
              paddingHorizontal: isLargeScreenLocal ? 16 : 14,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="magnify"
            size={searchIconSize}
            color="#65676B"
            style={{ marginRight: 12 }}
          />
          <TextInput
            ref={searchInputRef}
            placeholder={getSearchPlaceholder()}
            placeholderTextColor="#65676B"
            value={searchQuery}
            onChangeText={handleSearchChange}
            onSubmitEditing={handleSearchSubmit}
            style={[styles.searchInput, { fontSize: fontSizeSearch }]}
            returnKeyType="search"
          />
        </View>
        
        {/* Desktop/Tablet Search Results Dropdown */}
        {renderSearchResults()}
      </View>

      <View
        style={[
          styles.centerSection,
          {
            flex: isLargeScreenLocal ? 1.2 : isTablet ? 1 : 0.8,
            gap: isTablet ? 12 : 16,
            maxWidth: isLargeScreenLocal ? 720 : undefined,
          },
        ]}
      >
        {navScreens.map((screen) => renderNavButton(screen, navIconSize))}
      </View>

      <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={[styles.navItemWrapper]}>
        <Pressable
          style={(state: any) => [
            styles.navBtn,
            state.hovered && !isActive('notification') && styles.navBtnHover,
          ]}
          onPress={() => {
            toggleSearch(false);
            onNotificationPress?.();
          }}
          onHoverIn={() => {
            if (Platform.OS === 'web') {
              setIsBellHovered(true);
            }
          }}
          onHoverOut={() => {
            if (Platform.OS === 'web') {
              setIsBellHovered(false);
            }
          }}
        >
          <View>
            <MaterialCommunityIcons
              name="bell"
              size={navIconSize}
              color={getIconColor('notification')}
            />
            {notificationCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{displayNotificationCount}</Text>
              </View>
            )}
          </View>
          {isActive('notification') && <View style={styles.activeUnderline} />}
        </Pressable>

        {Platform.OS === 'web' && isBellHovered && (
          <View style={styles.tooltip}>
            <Text style={styles.tooltipText}>{getNavLabel('notification')}</Text>
          </View>
        )}
      </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },

  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  mobileLeftSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  menuBtn: {
    marginRight: 10,
    padding: 4,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },

  searchIconOnly: {
    borderWidth: 1,
    borderColor: '#8B0000',
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // 👇 UPDATED: Facebook-style flat gray pill, no border
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    backgroundColor: '#F0F2F5',
  },

  searchInput: {
    flex: 1,
    color: '#000',
    fontFamily: FONT_BODY,
    paddingVertical: Platform.select({ ios: 12, default: 8 }),
    borderWidth: 0,
    backgroundColor: 'transparent',
    // 👇 disables the browser's default black focus outline in
    // Chrome/Edge on React Native Web (same trick used in SignIn.tsx)
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },

  centerSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  navItemWrapper: {
    position: 'relative',
    alignItems: 'center',
  },

  // 👇 UPDATED: wider Facebook-style horizontal padding for a bigger tab
  // zone; the active state background tint (navBtnActive) has been
  // replaced by the activeUnderline bar below. (Desktop/tablet only.)
  navBtn: {
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },

  navBtnHover: {
    backgroundColor: 'rgba(0,0,0,0.05)',
  },

  // 👇 NEW: Facebook-style active indicator — a colored bar under the
  // active icon, same color (#8B0000) as the active icon itself.
  activeUnderline: {
    position: 'absolute',
    bottom: -1,
    left: '20%',
    right: '20%',
    height: 3,
    borderRadius: 2,
    backgroundColor: '#8B0000',
  },

  tooltip: {
    position: 'absolute',
    top: '100%',
    marginTop: 6,
    backgroundColor: '#2222229d',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    zIndex: 999,
    elevation: 10,
    minWidth: 70,
    alignItems: 'center',
  },

  tooltipText: {
    color: '#FFF',
    fontSize: 12,
    fontWeight: '500',
    fontFamily: FONT_BODY,
  },

  // 👇 UPDATED: matches TeacherHeader's mobile nav row exactly —
  // space-around spacing + paddingTop/paddingBottom instead of
  // paddingVertical, plus explicit white background.
  mobileNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 10,
    paddingBottom: 18,
    borderTopWidth: 1,
    borderTopColor: '#EEE',
    backgroundColor: '#FFF',
  },

  // 👇 NEW: fixed-size mobile nav icon box, matching TeacherHeader's
  // mobileNavItem (54x54) so icon spacing/hit targets are identical.
  mobileNavItem: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    position: 'relative',
    overflow: 'visible',
  },

  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    backgroundColor: '#8B0000',
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },

  badgeText: {
    color: '#FFF',
    fontSize: 9,
    fontWeight: WEIGHT_EMPHASIS,
    fontFamily: FONT_BODY,
  },

  // 👇 SEARCH RESULTS
  searchResultsContainer: {
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    backgroundColor: '#FFF',
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#EEE',
    zIndex: 1000,
    maxHeight: 320,
    overflow: 'hidden',
  },
  searchResultsMobile: {
    top: 48,
    left: 8,
    right: 8,
  },
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
  },
  resultIconBox: {
    width: 36,
    height: 36,
    borderRadius: 14,
    backgroundColor: '#F7EDED',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  resultContent: {
    flex: 1,
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: WEIGHT_EMPHASIS,
    fontFamily: FONT_BODY,
    color: '#111',
  },
  resultSubtitle: {
    fontSize: 12,
    color: '#888',
    fontFamily: FONT_BODY,
    marginTop: 2,
  },
  
  // 👇 EXPANDED MOBILE SEARCH
  expandedSearchContainer: {
    // Defined inline in component
  },
  
  expandedSearchInput: {
    // Defined inline in component
  },

  // 👇 highlighted-border focus state for the mobile expanded search
  // input, matching inputWrapperFocused / passwordContainerFocused in
  // SignIn.tsx (dark red border + slightly thicker width on focus).
  expandedSearchInputFocused: {
    borderWidth: 1.5,
    borderColor: '#8B0000',
  },

  // 👇 disables the browser's default black focus outline in
  // Chrome/Edge on React Native Web for the mobile expanded search TextInput.
  expandedSearchTextInput: {
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
});

export default Header;