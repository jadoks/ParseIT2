import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

// Display helper: "jade lisondra" -> "Jade Lisondra"
const toTitleCase = (value?: string | null): string =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s\-'’.])([a-zà-ÿ])/g, (_m, sep, ch) => sep + ch.toUpperCase());


type SidebarProps = {
  activeItem: string | null;
  onChange: (item: string) => void;
  isMobile: boolean;
  visible: boolean;
  onClose: () => void;
  adminName: string;
};

const MENU_ITEMS = [
  {
    label: "Dean's List",
    icon: (color: string) => (
      <MaterialCommunityIcons name="medal" size={18} color={color} />
    ),
  },
  {
    label: "Latin Honors",
    icon: (color: string) => (
      <Ionicons name="ribbon-outline" size={18} color={color} />
    ),
  },
  {
    label: "Prospectus",
    icon: (color: string) => (
      <MaterialCommunityIcons name="book-education-outline" size={18} color={color} />
    ),
  },
  {
    label: "Analytics",
    icon: (color: string) => (
      <Ionicons name="analytics-outline" size={18} color={color} />
    ),
  },
  {
    label: "Settings",
    icon: (color: string) => (
      <Feather name="settings" size={18} color={color} />
    ),
  },
  {
    label: "Logout",
    icon: (color: string) => (
      <MaterialCommunityIcons name="logout" size={18} color={color} />
    ),
  },
];

function MenuContent({
  activeItem,
  onChange,
  adminName,
  isMobileMenu = false,
}: {
  activeItem: string | null;
  onChange: (item: string) => void;
  adminName: string;
  isMobileMenu?: boolean;
}) {
  const firstLetter = adminName?.trim()?.charAt(0)?.toUpperCase() || "A";

  return (
    <View style={[styles.sidebar, isMobileMenu && styles.mobileSidebar]}>
      <View style={styles.logoArea}>
        <View style={styles.logoMini}>
          <Text style={styles.logoMiniText}>{firstLetter}</Text>
        </View>

        <View style={styles.workspaceTextWrap}>
          <Text style={styles.workspaceTitle}>{toTitleCase(adminName)}</Text>
          <Text style={styles.workspaceSubtitle}>Admin Workspace</Text>
        </View>
      </View>

      <Text style={styles.panelLabel}>TOOLS</Text>

      {/* Every item (Logout included) lives in the same list, so they all
          share the same layout and press behavior. A single divider
          separates Logout from the tools above it. */}
      {MENU_ITEMS.map((item) => {
        const isLogout = item.label === "Logout";
        const isActive = activeItem === item.label;
        const iconColor = isLogout || isActive ? "#8B0000" : "#667085";

        return (
          <View key={item.label}>
            {isLogout && <View style={styles.logoutDivider} />}
            <TouchableOpacity
              style={[styles.menuButton, isActive && styles.menuButtonActive]}
              onPress={() => onChange(item.label)}
              activeOpacity={0.7}
            >
              <View style={styles.iconWrap}>{item.icon(iconColor)}</View>

              <Text
                style={[
                  styles.menuText,
                  (isActive || isLogout) && styles.menuTextActive,
                ]}
              >
                {item.label}
              </Text>

              {isActive ? (
                <View style={styles.activeDot} />
              ) : !isLogout ? (
                <Ionicons name="chevron-forward" size={15} color="#98A2B3" />
              ) : null}
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

export default function Sidebar({
  activeItem,
  onChange,
  isMobile,
  visible,
  onClose,
  adminName,
}: SidebarProps) {
  if (!isMobile) {
    return (
      <MenuContent
        activeItem={activeItem}
        onChange={onChange}
        adminName={adminName}
      />
    );
  }

  // Selecting a menu item on mobile should update the active item AND
  // close the modal in one atomic action, so the two states never
  // become out of sync (which was causing the "snap back to last page"
  // behavior when the X button was tapped afterward).
  const handleMobileSelect = (item: string) => {
    onChange(item);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderLeft}>
              <View style={styles.modalIconBox}>
                <Feather name="menu" size={22} color="#8B0000" />
              </View>

              <View style={styles.modalHeaderTextWrap}>
                <Text style={styles.modalTitle}>Admin Tools</Text>
                <Text style={styles.modalSubtitle}>
                  Navigate Dean's List, Latin Honors, prospectus, analytics, settings, and account actions.
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={onClose}
              activeOpacity={0.85}
            >
              <Ionicons name="close" size={20} color="#7A4A4A" />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.modalContent}
          >
            <MenuContent
              activeItem={activeItem}
              onChange={handleMobileSelect}
              adminName={adminName}
              isMobileMenu={true}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 260,
    backgroundColor: "transparent",
    paddingHorizontal: 8,
    paddingTop: 16,
    paddingBottom: 16,
    margin: 8,
  },

  mobileSidebar: {
    width: "100%",
    margin: 0,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    borderRadius: 0,
    borderWidth: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
    backgroundColor: "transparent",
  },

  logoArea: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 22,
  },

  workspaceTextWrap: {
    flex: 1,
  },

  logoMini: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: "#8B0000",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  logoMiniText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 18,
  },

  workspaceTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "800",
  },

  workspaceSubtitle: {
    color: "#667085",
    fontSize: 12,
    marginTop: 2,
  },

  panelLabel: {
    color: "#98A2B3",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
    marginBottom: 10,
    marginLeft: 4,
  },

  menuButton: {
    minHeight: 52,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "transparent",
    marginBottom: 4,
  },

  menuButtonActive: {
    backgroundColor: "#F1E0E0",
    borderWidth: 1,
    borderColor: "#E8CCCC",
  },

  iconWrap: {
    width: 28,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  menuText: {
    flex: 1,
    color: "#344054",
    fontSize: 15,
    fontWeight: "600",
  },

  menuTextActive: {
    color: "#8B0000",
  },

  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#8B0000",
  },

  logoutDivider: {
    height: 1,
    backgroundColor: "#EBD4D4",
    marginHorizontal: 4,
    marginTop: 8,
    marginBottom: 8,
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
    maxWidth: 420,
    maxHeight: "88%",
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    overflow: "hidden",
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
    flex: 1,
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
    paddingBottom: 22,
  },
});