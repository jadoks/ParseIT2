import React from 'react';
import { StyleSheet, View } from 'react-native';
import AnnouncementBanner from '../components/AnnouncementBanner';

// The teacher screen uses the same soft banner as the student screen,
// plus the "Shared to N classes" line.
interface TeacherAnnouncementBannerProps {
  announcements: any[];
  isLoading?: boolean;
}

const TeacherAnnouncementBanner = ({ announcements = [], isLoading = false }: TeacherAnnouncementBannerProps) => (
  <View style={styles.wrap}>
    <AnnouncementBanner
      announcements={announcements}
      isLoading={isLoading}
      showAudience
      emptyMessage="Create an announcement to keep your classes updated."
    />
  </View>
);

const styles = StyleSheet.create({ wrap: { width: '100%' } });

export default TeacherAnnouncementBanner;