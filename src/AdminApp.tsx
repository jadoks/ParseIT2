import Constants from "expo-constants";
import React, { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import AdminDashboard from "./Final_Admin_Components/AdminDashboard";
import Analytics from "./Final_Admin_Components/Analytics";
import Header from "./Final_Admin_Components/Header";
import LatinHonors from "./Final_Admin_Components/LatinHonors";
import ManageAdmin from "./Final_Admin_Components/ManageAdmin";
import ManageClass from "./Final_Admin_Components/ManageClass";
import ManageStudent from "./Final_Admin_Components/ManageStudent";
import ManageTeacher from "./Final_Admin_Components/ManageTeacher";
import ManageUserData from "./Final_Admin_Components/ManageUserData";
import ProspectusManager from "./Final_Admin_Components/ProspectusManager";
import Settings from "./Final_Admin_Components/Settings";
import Sidebar from "./Final_Admin_Components/Sidebar";
import StudentAtRisk from "./Final_Admin_Components/StudentAtRisk";
import { ScrollRevealProvider, useScrollReveal } from "./screens/ScrollReveal";
import Honors from "./teacher_components/Honors";
import { FONT_BODY, FONT_TITLE, WEIGHT_EMPHASIS, WEIGHT_TITLE } from "./theme/typography";

// Display helper: "jade lisondra" -> "Jade Lisondra"
const toTitleCase = (value?: string | null): string =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s\-'’.])([a-zà-ÿ])/g, (_m, sep, ch) => sep + ch.toUpperCase());


function getApiBaseUrl() {
  // Prefer the deployed backend URL on every platform — including native /
  // Expo Go — since EXPO_PUBLIC_ vars are inlined for native builds too, not
  // just web. Only fall back to guessing a local dev server's LAN IP when
  // no URL has been configured (e.g. testing against a backend running on
  // your own machine during local dev).
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  if (Platform.OS === "web") {
    console.warn("EXPO_PUBLIC_API_URL is not set; API calls will fail.");
  }

  const possibleHost =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost ||
    "";

  const host = possibleHost.split(":")[0];

  return host
    ? `http://${host}:5000`
    : "http://192.168.1.5:5000";
}

const API_BASE_URL = getApiBaseUrl();

const apiFetch = (url: string, options: any = {}) =>
  fetch(url, {
    credentials: 'include',
    ...options,
  });

type CurrentAdmin = {
  adminId: string;
  authUid?: string | null;
  firstName: string;
  lastName: string;
  email: string;
};

type Props = {
  onLogout: () => void;
  currentAdmin: CurrentAdmin;
};

// Snapshot of the navigation state we can jump back to.
type ScreenSnapshot = {
  activeTopNav: string;
  activeSideNav: string | null;
  activeContentScreen: string;
};

export default function AdminApp({ onLogout, currentAdmin }: Props) {
  const { width } = useWindowDimensions();
  // Charts and numbers on the Analytics page animate when they scroll into view.
  const reveal = useScrollReveal();

  const insets = useSafeAreaInsets();

  const safeAreaEdges = ['top', 'right', 'bottom', 'left'] as const;

  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1100;

  const adminName =
    toTitleCase(`${currentAdmin.firstName || ""} ${currentAdmin.lastName || ""}`) || "Admin";

  const [activeTopNav, setActiveTopNav] = useState("Dashboard");
  const [activeSideNav, setActiveSideNav] = useState<string | null>(null);
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [activeContentScreen, setActiveContentScreen] = useState("Dashboard");
  const [isLogoutModalVisible, setIsLogoutModalVisible] = useState(false);
  const [studentAtRiskVisible, setStudentAtRiskVisible] = useState(false);

  // Set by the dashboard's "+ Add" on the Manage Class card. ManageClass reads
  // it on mount, opens the Add Class modal, then clears it via
  // onAutoOpenHandled so it doesn't re-open on later visits.
  const [openAddClassOnArrival, setOpenAddClassOnArrival] = useState(false);

  // Remembers whatever screen the user was on right before we navigated
  // to Settings/Analytics, so "close" can send them back to it instead
  // of always hardcoding Dashboard.
  const [previousScreen, setPreviousScreen] = useState<ScreenSnapshot>({
    activeTopNav: "Dashboard",
    activeSideNav: null,
    activeContentScreen: "Dashboard",
  });

  const captureCurrentScreen = (): ScreenSnapshot => ({
    activeTopNav,
    activeSideNav,
    activeContentScreen,
  });

  const restoreScreen = (snapshot: ScreenSnapshot) => {
    setActiveTopNav(snapshot.activeTopNav);
    setActiveSideNav(snapshot.activeSideNav);
    setActiveContentScreen(snapshot.activeContentScreen);
    setSidebarVisible(false);
  };

  // 👇 BACK BUTTON HISTORY: independent of `previousScreen` above (which is
  // only used for the single-level Settings/Analytics "close" action), this
  // keeps a full stack of every screen we've passed through so the Android
  // hardware back button can step back through them one at a time instead
  // of immediately exiting to the phone's home screen.
  const screenHistoryRef = useRef<ScreenSnapshot[]>([]);
  const prevSnapshotRef = useRef<ScreenSnapshot>(captureCurrentScreen());

  useEffect(() => {
    const current: ScreenSnapshot = {
      activeTopNav,
      activeSideNav,
      activeContentScreen,
    };
    const prev = prevSnapshotRef.current;

    if (
      prev.activeTopNav !== current.activeTopNav ||
      prev.activeSideNav !== current.activeSideNav ||
      prev.activeContentScreen !== current.activeContentScreen
    ) {
      screenHistoryRef.current.push(prev);
      // Cap the stack so it can't grow forever on a long session.
      if (screenHistoryRef.current.length > 20) {
        screenHistoryRef.current.shift();
      }
      prevSnapshotRef.current = current;
    }
  }, [activeTopNav, activeSideNav, activeContentScreen]);

  useEffect(() => {
    if (Platform.OS !== "android") return;

    const onHardwareBackPress = () => {
      // Close whatever overlay is open first, tap by tap.
      if (isLogoutModalVisible) {
        setIsLogoutModalVisible(false);
        return true;
      }
      if (studentAtRiskVisible) {
        setStudentAtRiskVisible(false);
        return true;
      }
      if (sidebarVisible) {
        setSidebarVisible(false);
        return true;
      }

      // Step back through the in-app navigation history.
      if (screenHistoryRef.current.length > 0) {
        const previous = screenHistoryRef.current.pop() as ScreenSnapshot;
        prevSnapshotRef.current = previous;
        restoreScreen(previous);
        return true;
      }

      // No history left — fall back to Dashboard instead of exiting.
      if (activeContentScreen !== "Dashboard") {
        const dashboardSnapshot: ScreenSnapshot = {
          activeTopNav: "Dashboard",
          activeSideNav: null,
          activeContentScreen: "Dashboard",
        };
        prevSnapshotRef.current = dashboardSnapshot;
        restoreScreen(dashboardSnapshot);
        return true;
      }

      // Already on Dashboard with nothing to go back to: let the system
      // handle it (this exits the app), matching normal Android behavior.
      return false;
    };

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      onHardwareBackPress
    );

    return () => subscription.remove();
  }, [isLogoutModalVisible, studentAtRiskVisible, sidebarVisible, activeContentScreen]);

  const handleTopNavChange = (item: string) => {
    setPreviousScreen(captureCurrentScreen());
    setActiveTopNav(item);
    setActiveSideNav(null);
    setActiveContentScreen(item);
    setSidebarVisible(false);
  };

  const confirmLogout = async () => {
    try {
      await apiFetch(`${API_BASE_URL}/auth/session-logout`, {
        method: "POST",
      });
    } catch {}

    setIsLogoutModalVisible(false);
    setActiveTopNav("Dashboard");
    setActiveSideNav(null);
    setActiveContentScreen("Dashboard");
    setSidebarVisible(false);
    onLogout();
  };

  const handleSideNavChange = (item: string) => {
    if (item === "Logout") {
      setSidebarVisible(false);
      setIsLogoutModalVisible(true);
      return;
    }

    // Save where the user currently is before jumping to Settings/Analytics.
    setPreviousScreen(captureCurrentScreen());

    setActiveTopNav("Dashboard");
    setActiveSideNav(item);
    setActiveContentScreen(item);
    setSidebarVisible(false);
  };

  // Pass this as onClose to Settings/Analytics — it returns the user to
  // whatever screen they were on right before opening it.
  const handleGoToLastPage = () => {
    restoreScreen(previousScreen);
  };

  const handleNavigateToManageClass = () => {
    setPreviousScreen(captureCurrentScreen());
    setActiveTopNav("Class");
    setActiveSideNav(null);
    setActiveContentScreen("Class");
    setSidebarVisible(false);
  };

  const handleAddClassFromDashboard = () => {
    setOpenAddClassOnArrival(true);
    handleNavigateToManageClass();
  };

  const handleNavigateToManageAdmin = () => {
    setPreviousScreen(captureCurrentScreen());
    setActiveTopNav("Admin");
    setActiveSideNav(null);
    setActiveContentScreen("Admin");
    setSidebarVisible(false);
  };

  const handleNavigateToManageStudent = () => {
    setPreviousScreen(captureCurrentScreen());
    setActiveTopNav("Student");
    setActiveSideNav(null);
    setActiveContentScreen("Student");
    setSidebarVisible(false);
  };

  const handleNavigateToManageTeacher = () => {
    setPreviousScreen(captureCurrentScreen());
    setActiveTopNav("Teacher");
    setActiveSideNav(null);
    setActiveContentScreen("Teacher");
    setSidebarVisible(false);
  };

  const handleOpenStudentAtRisk = () => {
    setStudentAtRiskVisible(true);
    setSidebarVisible(false);
  };

  const handleCloseStudentAtRisk = () => {
    setStudentAtRiskVisible(false);
  };

  const handleNavigateToDashboard = () => {
    setPreviousScreen(captureCurrentScreen());
    setActiveTopNav("Dashboard");
    setActiveSideNav(null);
    setActiveContentScreen("Dashboard");
    setSidebarVisible(false);
  };

  const renderContent = () => {
    if (activeSideNav === "Dean's List") {
      return <Honors apiBaseUrl={API_BASE_URL} embedded />;
    }

    if (activeSideNav === "Latin Honors") {
      return <LatinHonors apiBaseUrl={API_BASE_URL} />;
    }

    if (activeSideNav === "Prospectus") {
      return <ProspectusManager />;
    }

    if (activeSideNav === "Analytics") {
      return (
        <Analytics
          width={width}
          apiBaseUrl={API_BASE_URL}
        />
      );
    }

    if (activeSideNav === "Settings") {
      return (
        <Settings
          width={width}
          onClose={handleGoToLastPage}
          apiBaseUrl={API_BASE_URL}
          currentAdmin={{
            adminId: currentAdmin.adminId,
            email: currentAdmin.email,
            firstName: currentAdmin.firstName,
          }}
        />
      );
    }

    if (activeTopNav === "Class" || activeContentScreen === "Class") {
      return (
        <ManageClass
          width={width}
          currentAdmin={currentAdmin}
          autoOpenAddModal={openAddClassOnArrival}
          onAutoOpenHandled={() => setOpenAddClassOnArrival(false)}
        />
      );
    }

    if (activeTopNav === "Admin" || activeContentScreen === "Admin") {
      return <ManageAdmin width={width} />;
    }

    if (activeTopNav === "Student" || activeContentScreen === "Student") {
      return <ManageStudent width={width} />;
    }

    if (activeTopNav === "Teacher" || activeContentScreen === "Teacher") {
      return <ManageTeacher width={width} />;
    }

    if (activeTopNav === "User Data" || activeContentScreen === "User Data") {
      return <ManageUserData width={width} apiBaseUrl={API_BASE_URL} />;
    }

    if (activeTopNav === "Dashboard" || activeContentScreen === "Dashboard") {
      return (
        <AdminDashboard
          width={width}
          onOpenManageClass={handleNavigateToManageClass}
          onAddClass={handleAddClassFromDashboard}
          onOpenManageAdmin={handleNavigateToManageAdmin}
          onOpenManageStudent={handleNavigateToManageStudent}
          onOpenManageTeacher={handleNavigateToManageTeacher}
          
        />
      );
    }

    return (
      <View style={styles.placeholderCard}>
        <Text style={styles.placeholderTitle}>{activeTopNav}</Text>
        <Text style={styles.placeholderSubtitle}>
          This section is ready for your next screen.
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView
        style={styles.safeArea}
        edges={safeAreaEdges}
          >
      <Header
        activeItem={activeTopNav}
        onChange={handleTopNavChange}
        isMobile={isMobile}
        isTablet={isTablet}
        onMenuPress={() => setSidebarVisible((prev) => !prev)}
        isSidebarOpen={sidebarVisible || activeSideNav !== null}
        adminId={currentAdmin.adminId}
        onOpenStudentAtRisk={handleOpenStudentAtRisk}
      />

      <View style={styles.body}>
        {!isMobile && (
          <Sidebar
            activeItem={activeSideNav}
            onChange={handleSideNavChange}
            isMobile={false}
            visible={true}
            onClose={() => {}}
            adminName={adminName}
          />
        )}

        <ScrollRevealProvider value={reveal.controller}>
          <ScrollView
            style={styles.content}
            contentContainerStyle={[
              styles.contentContainer,
              isMobile && styles.contentContainerMobile,
              styles.contentContainerGrow,
            ]}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="handled"
            onScroll={reveal.onScroll}
            scrollEventThrottle={32}
          >
            {renderContent()}
          </ScrollView>
        </ScrollRevealProvider>
      </View>

      {isMobile && (
        <Sidebar
          activeItem={activeSideNav}
          onChange={handleSideNavChange}
          isMobile={true}
          visible={sidebarVisible}
          onClose={() => setSidebarVisible(false)}
          adminName={adminName}
        />
      )}

      <Modal
        visible={studentAtRiskVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={handleCloseStudentAtRisk}
      >
        <SafeAreaView style={styles.safeArea} edges={safeAreaEdges}>
          <StudentAtRisk
            apiBaseUrl={API_BASE_URL}
            adminId={currentAdmin.adminId}
            onClose={handleCloseStudentAtRisk}
          />
        </SafeAreaView>
      </Modal>

      {/* Logout confirmation — same design as TeacherDrawerMenu's logout modal */}
      <Modal
        visible={isLogoutModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setIsLogoutModalVisible(false)}
      >
        <View style={styles.logoutModalOverlay}>
          <View style={styles.logoutModalContainer}>
            <Text style={styles.logoutModalTitle}>Are you sure you want to logout?</Text>
            <Text style={styles.logoutModalSubtitle}>
              You will need to sign in again to continue using your account.
            </Text>
            <View style={styles.logoutButtonsRow}>
              <Pressable
                style={styles.logoutCancelBtn}
                onPress={() => setIsLogoutModalVisible(false)}
              >
                <Text style={styles.logoutCancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.logoutConfirmBtn} onPress={confirmLogout}>
                <Text style={styles.logoutConfirmText}>Logout</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F5F7FB",
  },

  body: {
    flex: 1,
    flexDirection: "row",
  },

  content: {
    flex: 1,
  },

  contentContainer: {
    padding: 24,
    paddingBottom: 80,
  },

  contentContainerMobile: {
    padding: 16,
    paddingBottom: 28,
  },

  contentContainerGrow: {
    flexGrow: 1,
  },

  placeholderCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 28,
    borderWidth: 1,
    borderColor: "#EBD4D4",
  },

  placeholderTitle: {
    fontSize: 24,
    fontWeight: "700",
    color: "#2B1111",
    marginBottom: 8,
  },

  placeholderSubtitle: {
    fontSize: 14,
    color: "#8A6F6F",
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(43, 17, 17, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },

  modalCard: {
    width: "100%",
    maxWidth: 640,
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    overflow: "hidden",
  },

  modalCardMobile: {
    maxWidth: "100%",
  },

  modalHeader: {
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: "#F3E6E6",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },

  modalHeaderLeft: {
    flex: 1,
    flexDirection: "row",
    paddingRight: 16,
  },

  modalHeaderTextWrap: {
    justifyContent: "center",
    alignContent: "center",
  },

  modalIconBox: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: "#F1E0E0",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },

  modalTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#2B1111",
    marginBottom: 4,
  },

  modalSubtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: "#8A6F6F",
  },

  modalCloseButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: "#FAF5F5",
    alignItems: "center",
    justifyContent: "center",
  },

  modalContent: {
    padding: 24,
    paddingBottom: 12,
  },

  simpleMessage: {
    fontSize: 18,
    color: "#7A4A4A",
    lineHeight: 22,
  },

  messageBox: {
    minHeight: 110,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    backgroundColor: "#FAF5F5",
    padding: 16,
    justifyContent: "center",
  },

  messageTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#2B1111",
    marginBottom: 6,
  },

  messageText: {
    fontSize: 14,
    lineHeight: 21,
    color: "#7A4A4A",
  },

  modalFooter: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 22,
    flexDirection: "row",
    justifyContent: "center",
  },

  modalSecondaryButton: {
    height: 48,
    paddingHorizontal: 38,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2BFBF",
    backgroundColor: "#FAF5F5",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  modalSecondaryButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#7A4A4A",
  },

  modalDangerButton: {
    height: 48,
    paddingHorizontal: 38,
    borderRadius: 14,
    backgroundColor: "#8B0000",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },

  modalDangerButtonText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFFFFF",
    marginLeft: 8,
  },

  // ─── Logout confirmation — matches TeacherDrawerMenu ─────────────────────
  logoutModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  logoutModalContainer: {
    backgroundColor: "#FFF",
    borderRadius: 18,
    padding: 20,
    width: "88%",
    maxWidth: 360,
  },
  logoutModalTitle: {
    fontFamily: FONT_TITLE,
    fontSize: 20,
    fontWeight: WEIGHT_TITLE,
    color: "#222",
    textAlign: "center",
  },
  logoutModalSubtitle: {
    fontFamily: FONT_BODY,
    fontSize: 14,
    color: "#777",
    textAlign: "center",
    marginTop: 8,
  },
  logoutButtonsRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 20,
  },
  logoutCancelBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginRight: 10,
    borderRadius: 10,
    backgroundColor: "#F3F4F6",
  },
  logoutCancelText: {
    color: "#444",
    fontWeight: WEIGHT_EMPHASIS,
    fontFamily: FONT_BODY,
  },
  logoutConfirmBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: "#8B0000",
  },
  logoutConfirmText: {
    color: "#FFF",
    fontWeight: WEIGHT_EMPHASIS,
    fontFamily: FONT_BODY,
  },
});