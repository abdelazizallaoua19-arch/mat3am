import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  BellRing,
  Building2,
  CreditCard,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  QrCode,
  RefreshCw,
  WifiOff,
  X,
} from 'lucide-react';
import {
  auth,
  buildReissuedCardCode,
  clearSchoolRecordsBatch,
  fetchAttendanceRecords,
  fetchDailyReports,
  fetchSchoolSettings,
  fetchStudents,
  finalizeAbsentBatch,
  logoutUser,
  removeStudent,
  removeStudentsBatch,
  sanitizeId,
  saveAttendanceEntry,
  saveDailyReport,
  saveSchoolSettings,
  testConnection,
  updateStudentFields,
  upsertStudentsBatch,
} from './firebase';
import {
  AppSection,
  AttendanceRecord,
  AttendanceStatus,
  DailyReport,
  MealType,
  ScanMethod,
  SchoolSettings,
  StudentRecord,
} from './types';
import {
  deleteStudentPhoto,
  loadAllStudentPhotos,
  loadSchoolLogo,
  saveSchoolLogo,
  saveStudentPhoto,
} from './utils/photoStore';
import {
  enqueueOfflineScan,
  flushOfflineScansToFirestore,
  loadOfflineQueue,
} from './utils/offlineQueue';
import {
  clearLocalSchoolRecordsBatch,
  exportWorkspaceBackupJson,
  fetchLocalAttendanceRecords,
  fetchLocalDailyReports,
  fetchLocalSchoolSettings,
  fetchLocalStudents,
  finalizeLocalAbsentBatch,
  getSavedWorkspaceMode,
  LOCAL_UID,
  parseWorkspaceBackupFile,
  removeLocalStudent,
  removeLocalStudentsBatch,
  restoreLocalWorkspaceFromBackup,
  saveLocalAttendanceEntry,
  saveLocalDailyReport,
  saveLocalSchoolSettings,
  setSavedWorkspaceMode,
  updateLocalStudentFields,
  upsertLocalStudentsBatch,
  WorkspaceMode,
} from './utils/localWorkspaceStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { SchoolLogoBadge } from './components/SchoolLogoBadge';
import { PinLockScreen } from './components/PinLockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PortalHomeView } from './components/PortalHomeView';
import { OverviewDashboard } from './components/OverviewDashboard';
import { SchoolSettingsView } from './components/SchoolSettingsView';
import { StudentsAndImportView } from './components/StudentsAndImportView';
import { CardsGeneratorView } from './components/CardsGeneratorView';
import { ScannerAttendanceView } from './components/ScannerAttendanceView';
import { AlertsAndNoticesView } from './components/AlertsAndNoticesView';
import { SupervisorReportView } from './components/SupervisorReportView';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode | null>(() =>
    getSavedWorkspaceMode()
  );
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [customLogoUrl, setCustomLogoUrl] = useState<string | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(false);

  const [activeSection, setActiveSection] = useState<AppSection>('home');
  const [reportTab, setReportTab] = useState<'daily' | 'monthly'>('daily');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);

  const isLocalMode = workspaceMode === 'local';
  const activeUid = isLocalMode ? LOCAL_UID : user?.uid || null;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    testConnection().catch(() => {});
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser && getSavedWorkspaceMode() !== 'local') {
        setSavedWorkspaceMode('cloud');
        setWorkspaceMode('cloud');
      }
    });
    return unsub;
  }, []);

  const syncOfflineQueue = useCallback(
    async (uid: string, currentAttendance: AttendanceRecord[]): Promise<number> => {
      if (uid === LOCAL_UID) return 0;
      const queued = loadOfflineQueue(uid);
      setOfflineQueueCount(queued.length);
      if (queued.length === 0 || !navigator.onLine) return 0;

      const existingIds = new Set(currentAttendance.map((a) => a.id));
      const { synced, remaining } = await flushOfflineScansToFirestore(
        uid,
        existingIds
      );
      setOfflineQueueCount(remaining);
      if (synced > 0) {
        const refreshed = await fetchAttendanceRecords(uid);
        setAttendance(refreshed);
      }
      return synced;
    },
    []
  );

  const loadWorkspace = useCallback(
    async (uid: string, mode: WorkspaceMode) => {
      setLoadingData(true);
      setDataError(null);
      try {
        const [loadedSettings, loadedPhotos, loadedLogo] = await Promise.all([
          mode === 'local' ? fetchLocalSchoolSettings() : fetchSchoolSettings(uid),
          loadAllStudentPhotos().catch(() => ({})),
          loadSchoolLogo().catch(() => null),
        ]);
        setPhotos(loadedPhotos);
        setCustomLogoUrl(loadedLogo);
        setSettings(loadedSettings);
        if (loadedSettings?.pinHash) {
          const unlockedHash = sessionStorage.getItem(`canteen_unlocked_${uid}`);
          setPinUnlocked(unlockedHash === loadedSettings.pinHash);
        } else {
          setPinUnlocked(true);
        }
        setOfflineQueueCount(mode === 'local' ? 0 : loadOfflineQueue(uid).length);

        if (!loadedSettings) {
          setStudents([]);
          setAttendance([]);
          setReports([]);
          setActiveSection('settings');
        } else if (mode === 'local') {
          const [loadedStudents, loadedAttendance, loadedReports] =
            await Promise.all([
              fetchLocalStudents(),
              fetchLocalAttendanceRecords(),
              fetchLocalDailyReports(),
            ]);
          setStudents(loadedStudents);
          setAttendance(loadedAttendance);
          setReports(loadedReports);
        } else {
          const [loadedStudents, loadedAttendance, loadedReports] =
            await Promise.all([
              fetchStudents(uid),
              fetchAttendanceRecords(uid),
              fetchDailyReports(uid),
            ]);
          setStudents(loadedStudents);

          const queued = loadOfflineQueue(uid);
          if (queued.length > 0 && navigator.onLine) {
            const existingIds = new Set(loadedAttendance.map((a) => a.id));
            const { synced, remaining } = await flushOfflineScansToFirestore(
              uid,
              existingIds
            );
            setOfflineQueueCount(remaining);
            if (synced > 0) {
              const refreshedAttendance = await fetchAttendanceRecords(uid);
              setAttendance(refreshedAttendance);
            } else {
              setAttendance(loadedAttendance);
            }
          } else if (queued.length > 0) {
            const map = new Map(loadedAttendance.map((a) => [a.id, a]));
            for (const q of queued) {
              map.set(q.id, {
                id: q.id,
                ownerId: uid,
                studentId: q.studentId,
                date: q.date,
                mealType: q.mealType,
                status: q.status,
                scanMethod: q.scanMethod,
                note: q.note,
              });
            }
            setAttendance(
              Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date))
            );
          } else {
            setAttendance(loadedAttendance);
          }
          setReports(loadedReports);
        }
      } catch (err) {
        setDataError(
          err instanceof Error ? err.message : 'تعذر تحميل بيانات المؤسسة.'
        );
      } finally {
        setLoadingData(false);
      }
    },
    []
  );

  useEffect(() => {
    if (workspaceMode === 'local') {
      loadWorkspace(LOCAL_UID, 'local');
    } else if (authReady && user) {
      loadWorkspace(user.uid, 'cloud');
    } else if (authReady && !user) {
      setSettings(null);
      setStudents([]);
      setAttendance([]);
      setReports([]);
      setCustomLogoUrl(null);
      setPinUnlocked(false);
      setActiveSection('home');
      setOfflineQueueCount(0);
    }
  }, [authReady, user, workspaceMode, loadWorkspace]);

  useEffect(() => {
    if (!isLocalMode && isOnline && user && settings && offlineQueueCount > 0) {
      syncOfflineQueue(user.uid, attendance).catch(() => {});
    }
  }, [isLocalMode, isOnline, user, settings, offlineQueueCount, attendance, syncOfflineQueue]);

  const alertCount = useMemo(() => {
    if (!settings) return 0;
    const counts: Record<string, number> = {};
    for (const rec of attendance) {
      if (rec.status === 'absent_unjustified') {
        counts[rec.studentId] = (counts[rec.studentId] || 0) + 1;
      }
    }
    return students.filter(
      (s) => s.active && (counts[s.id] || 0) >= settings.absenceAlertThreshold
    ).length;
  }, [students, attendance, settings]);

  const handleEnterLocalMode = () => {
    setSavedWorkspaceMode('local');
    setWorkspaceMode('local');
  };

  const handleExitWorkspace = async () => {
    setSavedWorkspaceMode(null);
    setWorkspaceMode(null);
    setSettings(null);
    setStudents([]);
    setAttendance([]);
    setReports([]);
    setPinUnlocked(false);
    setActiveSection('home');
    if (user) {
      await logoutUser().catch(() => {});
    }
  };

  if (!authReady && workspaceMode !== 'local') {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="text-sm font-semibold text-slate-600">
          جاري تهيئة البرنامج...
        </div>
      </div>
    );
  }

  if (!activeUid) {
    return <AuthGate onEnterLocalMode={handleEnterLocalMode} />;
  }

  const handleSaveSchoolSettings = async (
    formData: Omit<SchoolSettings, 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const wasMissing = !settings;
    const saved = isLocalMode
      ? await saveLocalSchoolSettings(formData)
      : await saveSchoolSettings(activeUid, formData, Boolean(settings));
    setSettings(saved);
    if (saved.pinHash) {
      sessionStorage.setItem(`canteen_unlocked_${activeUid}`, saved.pinHash);
    } else {
      sessionStorage.removeItem(`canteen_unlocked_${activeUid}`);
    }
    setPinUnlocked(true);
    if (wasMissing) {
      if (isLocalMode) {
        const [loadedStudents, loadedAttendance, loadedReports] =
          await Promise.all([
            fetchLocalStudents(),
            fetchLocalAttendanceRecords(),
            fetchLocalDailyReports(),
          ]);
        setStudents(loadedStudents);
        setAttendance(loadedAttendance);
        setReports(loadedReports);
      } else {
        const [loadedStudents, loadedAttendance, loadedReports] =
          await Promise.all([
            fetchStudents(activeUid),
            fetchAttendanceRecords(activeUid),
            fetchDailyReports(activeUid),
          ]);
        setStudents(loadedStudents);
        setAttendance(loadedAttendance);
        setReports(loadedReports);
      }
      setActiveSection('home');
    }
  };

  const handleExportFullBackup = () => {
    exportWorkspaceBackupJson({
      settings,
      students,
      attendance,
      reports,
      photos,
      customLogoUrl,
    });
  };

  const handleImportFullBackup = async (file: File) => {
    const payload = await parseWorkspaceBackupFile(file);
    if (isLocalMode) {
      await restoreLocalWorkspaceFromBackup(payload);
      await loadWorkspace(LOCAL_UID, 'local');
      setActiveSection('home');
      return;
    }

    if (payload.customLogoUrl) {
      await saveSchoolLogo(payload.customLogoUrl).catch(() => {});
      setCustomLogoUrl(payload.customLogoUrl);
    }
    for (const [studentId, dataUrl] of Object.entries(payload.photos)) {
      if (
        typeof dataUrl === 'string' &&
        dataUrl.startsWith('data:image/') &&
        dataUrl.length < 300000
      ) {
        await saveStudentPhoto(studentId, dataUrl).catch(() => {});
      }
    }
    if (payload.settings) {
      await saveSchoolSettings(
        activeUid,
        {
          schoolName: payload.settings.schoolName,
          wilaya: payload.settings.wilaya,
          academicYear: payload.settings.academicYear,
          supervisorName: payload.settings.supervisorName,
          advisorName: payload.settings.advisorName || '',
          bursarName: payload.settings.bursarName || '',
          regimeMode: payload.settings.regimeMode || 'half_board',
          enabledMeals: payload.settings.enabledMeals || ['lunch'],
          absenceAlertThreshold: payload.settings.absenceAlertThreshold || 3,
          logoMode: payload.settings.logoMode || 'default',
          pinHash: '',
        },
        Boolean(settings)
      );
    }
    if (payload.students.length > 0) {
      const existingIds = new Set(students.map((s) => s.id));
      await upsertStudentsBatch(activeUid, payload.students, existingIds);
    }
    await loadWorkspace(activeUid, 'cloud');
    setActiveSection('home');
  };

  if (!loadingData && settings?.pinHash && !pinUnlocked) {
    return (
      <PinLockScreen
        uid={activeUid}
        settings={settings}
        customLogoUrl={customLogoUrl}
        isLocalMode={isLocalMode}
        onExitWorkspace={handleExitWorkspace}
        onUnlocked={() => {
          sessionStorage.setItem(`canteen_unlocked_${activeUid}`, settings.pinHash!);
          setPinUnlocked(true);
        }}
      />
    );
  }

  // Mandatory onboarding gate when signed in without institution info
  if (!loadingData && !settings) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#F8F9FA] flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <SchoolLogoBadge
                mode="default"
                customLogoUrl={customLogoUrl}
                className="w-8 h-8"
              />
              <span className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                المطعم المدرسي للثانويات — تهيئة مؤسسة جديدة
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={handleExitWorkspace}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isLocalMode ? 'العودة لبداية البرنامج' : 'تسجيل الخروج'}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8">
          {dataError && (
            <div className="max-w-4xl mx-auto mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {dataError}
            </div>
          )}

          <div className="max-w-4xl mx-auto mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-950 leading-relaxed">
            <strong>مرحباً بك في فضاء مشرف التربية.</strong> لإطلاق البرنامج الخاص بمؤسستك، يرجى إدخال بيانات الثانوية والنظام المعتمد أدناه (أو استعادة نسخة احتياطية أسفل الصفحة).
          </div>

          <SchoolSettingsView
            uid={activeUid}
            settings={null}
            customLogoUrl={customLogoUrl}
            isInitialOnboarding={true}
            isLocalMode={isLocalMode}
            onCustomLogoChanged={setCustomLogoUrl}
            onImportFullBackup={handleImportFullBackup}
            onSave={handleSaveSchoolSettings}
          />
        </main>
      </div>
    );
  }

  const handleUpsertStudents = async (
    items: Array<Omit<StudentRecord, 'ownerId' | 'createdAt' | 'updatedAt'>>
  ) => {
    if (isLocalMode) {
      await upsertLocalStudentsBatch(items);
      const refreshed = await fetchLocalStudents();
      setStudents(refreshed);
      return;
    }
    const existingIds = new Set(students.map((s) => s.id));
    await upsertStudentsBatch(activeUid, items, existingIds);
    const refreshed = await fetchStudents(activeUid);
    setStudents(refreshed);
  };

  const handleToggleStudentActive = async (studentId: string, active: boolean) => {
    if (isLocalMode) {
      await updateLocalStudentFields(studentId, { active });
    } else {
      await updateStudentFields(activeUid, studentId, { active });
    }
    setStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, active } : s))
    );
  };

  const handleReissueStudentCard = async (studentId: string): Promise<string> => {
    const target = students.find((s) => s.id === studentId);
    const newCode = buildReissuedCardCode(target?.matricule || studentId);
    if (isLocalMode) {
      await updateLocalStudentFields(studentId, { cardCode: newCode });
    } else {
      await updateStudentFields(activeUid, studentId, { cardCode: newCode });
    }
    setStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, cardCode: newCode } : s))
    );
    return newCode;
  };

  const handleDeleteStudent = async (studentId: string) => {
    const linkedAttendanceIds = attendance
      .filter((a) => a.studentId === studentId)
      .map((a) => a.id);
    if (linkedAttendanceIds.length > 0) {
      if (isLocalMode) {
        await clearLocalSchoolRecordsBatch(linkedAttendanceIds, []);
      } else {
        await clearSchoolRecordsBatch(activeUid, linkedAttendanceIds, []);
      }
      setAttendance((prev) => prev.filter((a) => a.studentId !== studentId));
    }
    if (isLocalMode) {
      await removeLocalStudent(studentId);
    } else {
      await removeStudent(activeUid, studentId);
    }
    await deleteStudentPhoto(studentId).catch(() => {});
    setStudents((prev) => prev.filter((s) => s.id !== studentId));
    setPhotos((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
  };

  const handleDeleteStudentsBatch = async (
    studentIds: string[],
    alsoClearAllReports: boolean
  ) => {
    if (studentIds.length === 0) return;
    const idSet = new Set(studentIds);
    const linkedAttendanceIds = alsoClearAllReports
      ? attendance.map((a) => a.id)
      : attendance.filter((a) => idSet.has(a.studentId)).map((a) => a.id);
    const reportIdsToClear = alsoClearAllReports ? reports.map((r) => r.id) : [];

    if (linkedAttendanceIds.length > 0 || reportIdsToClear.length > 0) {
      if (isLocalMode) {
        await clearLocalSchoolRecordsBatch(linkedAttendanceIds, reportIdsToClear);
      } else {
        await clearSchoolRecordsBatch(
          activeUid,
          linkedAttendanceIds,
          reportIdsToClear
        );
      }
    }

    if (isLocalMode) {
      await removeLocalStudentsBatch(studentIds);
    } else {
      await removeStudentsBatch(activeUid, studentIds);
    }
    await Promise.all(
      studentIds.map((id) => deleteStudentPhoto(id).catch(() => {}))
    );

    setStudents((prev) => prev.filter((s) => !idSet.has(s.id)));
    setPhotos((prev) => {
      const next = { ...prev };
      for (const id of studentIds) delete next[id];
      return next;
    });
    if (alsoClearAllReports) {
      setAttendance([]);
      setReports([]);
    } else {
      setAttendance((prev) => prev.filter((a) => !idSet.has(a.studentId)));
    }
  };

  const handlePhotoUpdated = async (studentId: string, dataUrl: string) => {
    setPhotos((prev) => ({ ...prev, [studentId]: dataUrl }));
    const target = students.find((s) => s.id === studentId);
    if (target && !target.hasPhoto) {
      if (isLocalMode) {
        await updateLocalStudentFields(studentId, { hasPhoto: true });
      } else {
        await updateStudentFields(activeUid, studentId, { hasPhoto: true });
      }
      setStudents((prev) =>
        prev.map((s) => (s.id === studentId ? { ...s, hasPhoto: true } : s))
      );
    }
  };

  const handlePhotosImported = async (importedMap: Record<string, string>) => {
    setPhotos((prev) => ({ ...prev, ...importedMap }));
    const studentIdsToFlag = students
      .filter((s) => !s.hasPhoto && Boolean(importedMap[s.id]))
      .map((s) => s.id);
    if (studentIdsToFlag.length > 0) {
      await Promise.all(
        studentIdsToFlag.map((id) =>
          (isLocalMode
            ? updateLocalStudentFields(id, { hasPhoto: true })
            : updateStudentFields(activeUid, id, { hasPhoto: true })
          ).catch(() => {})
        )
      );
      const idSet = new Set(studentIdsToFlag);
      setStudents((prev) =>
        prev.map((s) => (idSet.has(s.id) ? { ...s, hasPhoto: true } : s))
      );
    }
  };

  const handleRecordAttendance = async (params: {
    studentId: string;
    date: string;
    mealType: MealType;
    status: AttendanceStatus;
    scanMethod: ScanMethod;
    note?: string;
  }) => {
    if (isLocalMode) {
      const saved = await saveLocalAttendanceEntry(params);
      setAttendance((prev) => {
        const filtered = prev.filter((a) => a.id !== saved.id);
        return [saved, ...filtered];
      });
      return;
    }

    const recordId = sanitizeId(
      `${params.date}_${params.mealType}_${params.studentId}`
    );
    const existsAlready = attendance.some((a) => a.id === recordId);

    const queueFallback = () => {
      enqueueOfflineScan({
        uid: activeUid,
        studentId: params.studentId,
        date: params.date,
        mealType: params.mealType,
        status: params.status,
        scanMethod: params.scanMethod,
        note: params.note || '',
      });
      setOfflineQueueCount(loadOfflineQueue(activeUid).length);
      const localRecord: AttendanceRecord = {
        id: recordId,
        ownerId: activeUid,
        studentId: params.studentId,
        date: params.date,
        mealType: params.mealType,
        status: params.status,
        scanMethod: params.scanMethod,
        note: params.note || '',
      };
      setAttendance((prev) => {
        const filtered = prev.filter((a) => a.id !== localRecord.id);
        return [localRecord, ...filtered];
      });
    };

    if (!navigator.onLine) {
      queueFallback();
      return;
    }

    try {
      const saved = await saveAttendanceEntry(activeUid, {
        ...params,
        existsAlready,
      });
      setAttendance((prev) => {
        const filtered = prev.filter((a) => a.id !== saved.id);
        return [saved, ...filtered];
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!navigator.onLine || /offline|network|unavailable/i.test(msg)) {
        queueFallback();
        return;
      }
      throw err;
    }
  };

  const handleFinalizeAbsent = async (
    entries: Array<{ studentId: string; date: string; mealType: MealType }>
  ) => {
    if (isLocalMode) {
      await finalizeLocalAbsentBatch(entries);
      const refreshed = await fetchLocalAttendanceRecords();
      setAttendance(refreshed);
      return;
    }
    await finalizeAbsentBatch(activeUid, entries);
    const refreshed = await fetchAttendanceRecords(activeUid);
    setAttendance(refreshed);
  };

  const handleSaveReport = async (
    report: Omit<DailyReport, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (isLocalMode) {
      const saved = await saveLocalDailyReport(report);
      setReports((prev) => {
        const filtered = prev.filter((r) => r.id !== saved.id);
        return [saved, ...filtered];
      });
      return;
    }
    const reportId = sanitizeId(`${report.date}_${report.mealType}`);
    const existsAlready = reports.some((r) => r.id === reportId);
    const saved = await saveDailyReport(activeUid, report, existsAlready);
    setReports((prev) => {
      const filtered = prev.filter((r) => r.id !== saved.id);
      return [saved, ...filtered];
    });
  };

  const handleNavigateFromPortal = (
    section: AppSection,
    targetReportTab?: 'daily' | 'monthly'
  ) => {
    if (section === 'reports' && targetReportTab) {
      setReportTab(targetReportTab);
    } else if (section === 'reports') {
      setReportTab('daily');
    }
    setActiveSection(section);
  };

  const navItems: Array<{
    id: AppSection;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'home',
      label: 'الصفحة الرئيسية',
      icon: Home,
    },
    {
      id: 'overview',
      label: 'لوحة المتابعة',
      icon: LayoutDashboard,
    },
    {
      id: 'import',
      label: 'التلاميذ والرقمنة',
      icon: FileSpreadsheet,
    },
    {
      id: 'cards',
      label: 'بطاقات الإطعام QR',
      icon: CreditCard,
    },
    {
      id: 'scanner',
      label: 'مسح الدخول اليومي',
      icon: QrCode,
    },
    {
      id: 'alerts',
      label: 'إشعارات الغياب',
      icon: BellRing,
      badge: alertCount > 0 ? alertCount : undefined,
    },
    {
      id: 'reports',
      label: 'التقارير والمقتصدية',
      icon: FileText,
    },
    {
      id: 'settings',
      label: 'معلومات المؤسسة',
      icon: Building2,
    },
  ];

  const activeNavLabel =
    navItems.find((n) => n.id === activeSection)?.label || 'المطعم المدرسي';

  return (
    <div dir="rtl" className="min-h-screen bg-[#F8F9FA] flex">
      <aside
        className={`no-print fixed lg:static inset-y-0 right-0 z-40 w-64 bg-white border-l border-slate-200 flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <SchoolLogoBadge
                mode={settings?.logoMode || 'default'}
                customLogoUrl={customLogoUrl}
                className="w-8 h-8"
              />
              <span className="text-sm font-extrabold text-slate-900 truncate">
                المطعم المدرسي
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-slate-500 hover:text-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    handleNavigateFromPortal(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#0F5132] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs text-slate-600 truncate">
            <p className="font-bold text-slate-900 truncate">
              {settings?.supervisorName || user?.displayName || 'مشرف التربية'}
            </p>
            <p className="text-slate-500 truncate font-mono text-[11px]">
              {isLocalMode ? 'حفظ محلي على هذا الجهاز' : user?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExitWorkspace}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isLocalMode ? 'تغيير الوضع / البداية' : 'تسجيل الخروج'}
          </button>
        </div>
      </aside>

      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="no-print fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-300 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="font-semibold text-slate-800 truncate">
                {settings?.schoolName || 'المطعم المدرسي'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isLocalMode ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#0F5132] whitespace-nowrap">
                <HardDrive className="w-3.5 h-3.5" />
                وضع محلي (بدون نت)
              </span>
            ) : (
              <>
                {!isOnline && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 whitespace-nowrap">
                    <WifiOff className="w-3.5 h-3.5" />
                    وضع عدم الاتصال ({offlineQueueCount} للمزامنة)
                  </span>
                )}

                {isOnline && offlineQueueCount > 0 && (
                  <button
                    type="button"
                    onClick={() => syncOfflineQueue(activeUid, attendance)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 text-amber-900 text-xs font-bold hover:bg-amber-200 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    مزامنة ({offlineQueueCount})
                  </button>
                )}
              </>
            )}

            <PWAInstallButton />

            {settings?.pinHash && (
              <button
                type="button"
                onClick={() => {
                  sessionStorage.removeItem(`canteen_unlocked_${activeUid}`);
                  setPinUnlocked(false);
                }}
                title="قفل البرنامج بكلمة الحماية"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-[#0F5132]" />
                قفل البرنامج
              </button>
            )}

            {settings && activeSection !== 'home' && (
              <button
                type="button"
                onClick={() => setActiveSection('home')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Home className="w-3.5 h-3.5" />
                الرئيسية
              </button>
            )}

            {settings && (
              <button
                type="button"
                onClick={() => setActiveSection('scanner')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F5132] text-white text-xs font-bold hover:bg-[#0c4128] cursor-pointer whitespace-nowrap shrink-0"
              >
                <QrCode className="w-3.5 h-3.5" />
                مسح البطاقات
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1280px] w-full mx-auto">
          {loadingData ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
              جاري تحميل سجلات المؤسسة والتلاميذ...
            </div>
          ) : (
            <>
              {dataError && (
                <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {dataError}
                </div>
              )}

              {settings && activeSection === 'home' && (
                <PortalHomeView
                  settings={settings}
                  students={students}
                  attendance={attendance}
                  reportsCount={reports.length}
                  alertCount={alertCount}
                  customLogoUrl={customLogoUrl}
                  onNavigate={handleNavigateFromPortal}
                />
              )}

              {activeSection === 'settings' && (
                <SchoolSettingsView
                  uid={activeUid}
                  settings={settings}
                  customLogoUrl={customLogoUrl}
                  isLocalMode={isLocalMode}
                  onCustomLogoChanged={setCustomLogoUrl}
                  onExportFullBackup={handleExportFullBackup}
                  onImportFullBackup={handleImportFullBackup}
                  onSave={handleSaveSchoolSettings}
                />
              )}

              {settings && activeSection === 'overview' && (
                <OverviewDashboard
                  settings={settings}
                  students={students}
                  attendance={attendance}
                  onNavigate={setActiveSection}
                />
              )}

              {settings && activeSection === 'import' && (
                <StudentsAndImportView
                  uid={activeUid}
                  settings={settings}
                  students={students}
                  photos={photos}
                  onUpsertStudents={handleUpsertStudents}
                  onDeleteStudent={handleDeleteStudent}
                  onDeleteStudentsBatch={handleDeleteStudentsBatch}
                  onPhotoUpdated={handlePhotoUpdated}
                  onToggleStudentActive={handleToggleStudentActive}
                  onReissueStudentCard={handleReissueStudentCard}
                  onPhotosImported={handlePhotosImported}
                />
              )}

              {settings && activeSection === 'cards' && (
                <CardsGeneratorView
                  settings={settings}
                  students={students}
                  photos={photos}
                  customLogoUrl={customLogoUrl}
                  onPhotoUpdated={handlePhotoUpdated}
                />
              )}

              {settings && activeSection === 'scanner' && (
                <ScannerAttendanceView
                  settings={settings}
                  students={students}
                  attendance={attendance}
                  photos={photos}
                  isOnline={isLocalMode ? true : isOnline}
                  offlineQueueCount={isLocalMode ? 0 : offlineQueueCount}
                  onSyncOfflineQueue={() => syncOfflineQueue(activeUid, attendance)}
                  onRecordAttendance={handleRecordAttendance}
                  onFinalizeAbsent={handleFinalizeAbsent}
                />
              )}

              {settings && activeSection === 'alerts' && (
                <AlertsAndNoticesView
                  settings={settings}
                  students={students}
                  attendance={attendance}
                  photos={photos}
                  customLogoUrl={customLogoUrl}
                />
              )}

              {settings && activeSection === 'reports' && (
                <SupervisorReportView
                  settings={settings}
                  students={students}
                  attendance={attendance}
                  reports={reports}
                  initialTab={reportTab}
                  customLogoUrl={customLogoUrl}
                  onSaveReport={handleSaveReport}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
