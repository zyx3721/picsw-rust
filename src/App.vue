<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { provideWorkspace } from './composables/useWorkspaceContext';
import { CircleCheck, CircleX, X } from 'lucide-vue-next';
import { usePicbedWorkspace } from './composables/usePicbedWorkspace';
import { t, useI18n } from './i18n';
import CloseConfirmDialog from './components/dialogs/CloseConfirmDialog.vue';
import DeleteConfigDialog from './components/dialogs/DeleteConfigDialog.vue';
import GithubProxyDialog from './components/dialogs/GithubProxyDialog.vue';
import TaskProgressDialog from './components/dialogs/TaskProgressDialog.vue';
import TaskProgressBubble from './components/dialogs/TaskProgressBubble.vue';
import OverviewMetrics from './components/workspace/OverviewMetrics.vue';
import ConvertPanel from './components/workspace/ConvertPanel.vue';
import LocalUploadPanel from './components/workspace/LocalUploadPanel.vue';
import DownloadPanel from './components/workspace/DownloadPanel.vue';
import ConfigsPanel from './components/workspace/ConfigsPanel.vue';
import RecordsPanel from './components/workspace/RecordsPanel.vue';
import CloudSyncPanel from './components/workspace/CloudSyncPanel.vue';
import SyncTokenBanner from './components/workspace/SyncTokenBanner.vue';
import UpdateBanner from './components/workspace/UpdateBanner.vue';
import AboutPanel from './components/workspace/AboutPanel.vue';
import WorkspaceHeader from './components/workspace/WorkspaceHeader.vue';
import WorkspaceTabs from './components/workspace/WorkspaceTabs.vue';
import type { CloseAction } from './composables/workspace/closeBehavior';

const { locale } = useI18n();
watch(locale, () => {
  void getCurrentWindow().setTitle(t('app.title')).catch(() => undefined);
}, { immediate: true });

const closeConfirmOpen = ref(false);
let unlistenCloseRequested: (() => void) | undefined;

/// 视口较小时按比例整体缩放工作区，保证 13~16 英寸屏幕都有合适的布局密度
function applyWorkspaceScale() {
  const app = document.getElementById('app');
  if (!app) return;
  const scale = Math.min(1, Math.max(0.72, window.innerWidth / 1500));
  const body = app.style as CSSStyleDeclaration & { zoom?: string };
  body.zoom = scale >= 0.999 ? '' : scale.toFixed(3);
}

onMounted(() => {
  applyWorkspaceScale();
  window.addEventListener('resize', applyWorkspaceScale);
});

onMounted(async () => {
  unlistenCloseRequested = await getCurrentWindow().onCloseRequested(event => {
    event.preventDefault();
    if (closeAction.value === 'tray') {
      hideToTray();
      return;
    }
    if (closeAction.value === 'quit') {
      void invoke('exit_app');
      return;
    }
    closeConfirmOpen.value = true;
  });
});
onBeforeUnmount(() => {
  unlistenCloseRequested?.();
  window.removeEventListener('resize', applyWorkspaceScale);
});

/// 隐藏到托盘前把执行窗口收进右下角气泡，重新打开时不再直接弹出任务窗口
function hideToTray() {
  minimizeTaskProgress();
  void invoke('hide_main_window');
}

/// 关闭弹窗的选择：勾选「记住我的选择」时写入设置，之后同类关闭不再询问
function applyCloseDecision(action: Exclude<CloseAction, 'ask'>, remember: boolean) {
  closeConfirmOpen.value = false;
  if (remember) setCloseAction(action);
  if (action === 'quit') {
    void invoke('exit_app');
    return;
  }
  hideToTray();
}

const {
  activeTab,
  toast,
  toastKind,
  toastNoticeKey,
  request,
  loading,
  showMessage,
  showError,
  taskProgress,
  taskProgressSessions,
  activeTaskCount,
  activeSessionId,
  minimizeTaskProgress,
  openTaskProgress,
  dismissTaskProgress,
  clearFinishedTaskProgress,
  closeTaskProgress,
  resumeTaskProgress,
  cancelTaskProgress,
  configForm,
  configErrors,
  convertForm,
  pasteForm,
  configs,
  records,
  recordDetail,
  recordDetailOpen,
  batchFiles,
  deleteTarget,
  targetDropdownOpen,
  configTypeDropdownOpen,
  uploadDragActive,
  githubProxyDialogOpen,
  githubProxyEnabled,
  githubProxyURL,
  localTargetConfigId,
  localTargetDropdownOpen,
  localDocumentDragActive,
  localImageDragActive,
  localDocuments,
  localImages,
  localImageFilter,
  localFilteredImages,
  localMatchedImages,
  localMissingReferences,
  secretVisibility,
  isAuthed,
  supportedTypes,
  selectedFields,
  targetConfigs,
  selectedTargetConfig,
  totalImages,
  convertedCount,
  downloadableCount,
  replaceableCount,
  replaceSkippedCount,
  pendingFolder,
  replaceConfirmOpen,
  replaceBackup,
  replacing,
  canConvertBatch,
  hasGithubImages,
  localTargetConfigs,
  selectedLocalTargetConfig,
  localMatchedCount,
  localMissingCount,
  localConvertedCount,
  localReplaceableCount,
  localReplaceSkippedCount,
  canUploadLocalBatch,
  pendingLocalFolder,
  localReplaceConfirmOpen,
  localReplaceBackup,
  replacingLocal,
  successRecords,
  typeLabel,
  typeDescription,
  fieldLabel,
  fieldPlaceholder,
  secretFieldVisible,
  toggleSecretField,
  statusLabel,
  targetConfigLabel,
  localTargetConfigLabel,
  selectTargetConfig,
  selectLocalTargetConfig,
  setLocalImageFilter,
  selectConfigType,
  handleConfigTypeChange,
  resetConfigForm,
  resetConvertForm,
  setActiveTab,
  editConfig,
  copyConfig,
  saveConfig,
  testConfig,
  requestDeleteConfig,
  cancelDeleteConfig,
  confirmDeleteConfig,
  setDefault,
  handleFiles,
  handleFileDrop,
  chooseMarkdownFolder,
  confirmFolderScope,
  addPastedDocument,
  removeBatchFile,
  removeBatchFiles,
  clearBatchFiles,
  localStatusLabel,
  handleLocalDocumentFiles,
  handleLocalDocumentDrop,
  chooseLocalDocumentFolder,
  confirmLocalFolderScope,
  revealLocalDocument,
  handleLocalImageFiles,
  handleLocalImageDrop,
  scanLocalImageDirectory,
  addScannedLocalImages,
  removeLocalDocument,
  removeLocalDocuments,
  removeLocalImage,
  clearLocalDocuments,
  clearLocalImages,
analyzeBatch,
  convertBatch,
  analyzeLocalBatch,
  uploadLocalBatch,
  downloadDocuments,
  downloadDragActive,
  downloadItems,
  downloadTargetDir,
  downloadActive,
  downloadTotalCount,
  downloadSuccessCount,
  downloadFailedCount,
  downloadSkippedCount,
  downloadFilter,
  downloadFilteredItems,
  pendingDownloadFolder,
  canDownloadBatch,
  downloadStatusLabel,
  setDownloadFilter,
  handleDownloadDocumentFiles,
  handleDownloadDocumentDrop,
  chooseDownloadDocumentFolder,
  confirmDownloadFolderScope,
  removeDownloadDocument,
  removeDownloadDocuments,
  clearDownloadDocuments,
  selectDownloadDir,
  analyzeDownloadDocuments,
  downloadAllImages,
  syncAccount,
  secretBackend,
  syncPassword,
  syncPatInput,
  syncRemoteState,
  syncBusy,
  syncConnected,
  syncTokenInvalid,
  syncLastError,
  localConfigCount,
  syncStatusBadge,
  remoteVersionBadge,
  remoteVersionBadgeStale,
  lastSyncText,
  canSyncNow,
  syncNow,
  syncBanner,
  overrideCloudWithLocal,
  pushEmptyVaultLocal,
  resolveConflictWithCloudPassword,
  restoreRemoteVersion,
  forcePushLocal,
  passwordStatus,
  passwordBackend,
  lockSyncPassword,
  autoSyncDisplayChecked,
  autoSyncToggleEnabled,
  autoSyncToggleTitle,
  setAutoSyncEnabled,
  passwordModalOpen,
  passwordModalMode,
  openPasswordModal,
  closePasswordModal,
  cloudPwdModalOpen,
  openCloudPwdModal,
  closeCloudPwdModal,
  submitPasswordModal,
  unlockWithPassword,
  githubConnectOpen,
  githubConnectPreparing,
  deviceFlowUserCode,
  deviceFlowStatus,
  deviceFlowError,
  deviceFlowAvailable,
  patMode,
  autoSyncEnabled,
  openGithubConnect,
  revalidateConnection,
  cancelGithubConnect,
  openVerificationPage,
  copyUserCode,
  connectGithub,
  disconnectGithub,
  syncHistoryOpen,
  syncHistoryLoading,
  syncHistory,
  selectedRevisionSha,
  revisionPreview,
  revisionPreviewLoading,
  revisionError,
  restoringRevision,
  toggleSyncHistory,
  selectRevision,
  restoreRevision,
  updateStatus,
  updateVersion,
  updateProgress,
  updateNotes,
  lastCheckAt,
  showUpToDate,
  autoCheckUpdate,
  setAutoCheckUpdate,
  checkUpdate,
  startUpdate,
  applyUpdate,
  openUpdatePackage,
  closeAction,
  setCloseAction,
  closeGithubProxyDialog,
  confirmGithubProxyConvert,
  togglePreview,
  changedLines,
  revealSourceFile,
  downloadFile,
  downloadAll,
  openReplaceConfirm,
  replaceAll,
  downloadLocalFile,
  downloadAllLocalFiles,
  openLocalReplaceConfirm,
  replaceAllLocal,
  loadRecords,
  openRecordDetail,
  closeRecordDetail,
  deleteRecords,
  resetLocalUploadForm,
  clearWorkspaceDrafts,
} = usePicbedWorkspace();

provideWorkspace({
  activeTab, toast, toastKind, toastNoticeKey, request, loading, showMessage, showError,
  taskProgress,
  taskProgressSessions,
  activeTaskCount,
  activeSessionId,
  minimizeTaskProgress,
  openTaskProgress,
  dismissTaskProgress,
  clearFinishedTaskProgress,
  closeTaskProgress,
  resumeTaskProgress,
  cancelTaskProgress,
  configForm, configErrors, convertForm, pasteForm, configs, records, recordDetail, recordDetailOpen, batchFiles, deleteTarget,
  targetDropdownOpen, configTypeDropdownOpen, uploadDragActive, githubProxyDialogOpen, githubProxyEnabled, githubProxyURL,
  localTargetConfigId, localTargetDropdownOpen, localDocumentDragActive, localImageDragActive, localDocuments, localImages,
  localImageFilter, localFilteredImages, localMatchedImages, localMissingReferences,
  pendingLocalFolder, localReplaceConfirmOpen, localReplaceBackup, replacingLocal,
  downloadDocuments, downloadDragActive, downloadItems, downloadTargetDir, downloadActive, downloadTotalCount, downloadSuccessCount,
  downloadFailedCount, downloadSkippedCount, downloadFilter, downloadFilteredItems, pendingDownloadFolder, canDownloadBatch, downloadStatusLabel, setDownloadFilter,
  secretVisibility,
  isAuthed, supportedTypes, selectedFields, targetConfigs, selectedTargetConfig, totalImages, convertedCount,
  downloadableCount, replaceableCount, replaceSkippedCount, pendingFolder, replaceConfirmOpen, replaceBackup, replacing,
  canConvertBatch, hasGithubImages, localTargetConfigs, selectedLocalTargetConfig, localMatchedCount, localMissingCount,
  localConvertedCount, localReplaceableCount, localReplaceSkippedCount, canUploadLocalBatch, successRecords, typeLabel, typeDescription, fieldLabel, fieldPlaceholder, secretFieldVisible, toggleSecretField,
  statusLabel, targetConfigLabel, localTargetConfigLabel, selectTargetConfig, selectLocalTargetConfig, setLocalImageFilter, selectConfigType, handleConfigTypeChange,
  resetConfigForm, resetConvertForm, setActiveTab, editConfig, copyConfig, saveConfig, testConfig, requestDeleteConfig, cancelDeleteConfig,
  confirmDeleteConfig, setDefault, handleFiles, handleFileDrop, chooseMarkdownFolder, confirmFolderScope, addPastedDocument, removeBatchFile, removeBatchFiles, clearBatchFiles, localStatusLabel,
  handleLocalDocumentFiles, handleLocalDocumentDrop, chooseLocalDocumentFolder, confirmLocalFolderScope, revealLocalDocument, handleLocalImageFiles, handleLocalImageDrop, scanLocalImageDirectory, addScannedLocalImages, removeLocalDocument, removeLocalDocuments, removeLocalImage, clearLocalDocuments, clearLocalImages,
  handleDownloadDocumentFiles, handleDownloadDocumentDrop, chooseDownloadDocumentFolder, confirmDownloadFolderScope, removeDownloadDocument, removeDownloadDocuments, clearDownloadDocuments, selectDownloadDir, analyzeDownloadDocuments, downloadAllImages,
  syncAccount, secretBackend, syncPassword, syncPatInput, syncRemoteState, syncBusy, syncConnected, syncTokenInvalid, syncLastError, localConfigCount,
  syncStatusBadge, remoteVersionBadge, remoteVersionBadgeStale, lastSyncText, canSyncNow, syncNow, syncBanner, overrideCloudWithLocal, pushEmptyVaultLocal, resolveConflictWithCloudPassword, restoreRemoteVersion, forcePushLocal,
  passwordStatus, passwordBackend, lockSyncPassword, passwordModalOpen, passwordModalMode, openPasswordModal, closePasswordModal, cloudPwdModalOpen, openCloudPwdModal, closeCloudPwdModal,
  submitPasswordModal, unlockWithPassword, autoSyncDisplayChecked, autoSyncToggleEnabled, autoSyncToggleTitle, setAutoSyncEnabled, githubConnectOpen, githubConnectPreparing, deviceFlowUserCode, deviceFlowStatus, deviceFlowError, deviceFlowAvailable, patMode,
  autoSyncEnabled, openGithubConnect, revalidateConnection, cancelGithubConnect, openVerificationPage, copyUserCode, connectGithub, disconnectGithub,
  syncHistoryOpen, syncHistoryLoading, syncHistory, selectedRevisionSha, revisionPreview, revisionPreviewLoading, revisionError, restoringRevision,
  toggleSyncHistory, selectRevision, restoreRevision, updateStatus, updateVersion, updateProgress, updateNotes, lastCheckAt, showUpToDate, autoCheckUpdate, setAutoCheckUpdate, checkUpdate, startUpdate, applyUpdate, openUpdatePackage, closeAction, setCloseAction,
analyzeBatch, convertBatch, analyzeLocalBatch, uploadLocalBatch, closeGithubProxyDialog, confirmGithubProxyConvert,
  togglePreview, changedLines, revealSourceFile, downloadFile, downloadAll, openReplaceConfirm, replaceAll, downloadLocalFile, downloadAllLocalFiles, openLocalReplaceConfirm, replaceAllLocal, loadRecords,
  openRecordDetail, closeRecordDetail, deleteRecords, resetLocalUploadForm, clearWorkspaceDrafts,
});

</script>
<template>
  <main class="app-shell">
    <div v-if="toast" :key="toastNoticeKey" class="workspace-toast" :data-kind="toastKind" role="alert">
      <CircleCheck v-if="toastKind === 'success'" :size="18" />
      <CircleX v-else :size="18" />
      <span>{{ toast }}</span>
      <button class="toast-close" type="button" :aria-label="t('common.closeNotice')" @click="toast = ''">
        <X :size="16" />
      </button>
    </div>

    <section v-if="isAuthed" class="workspace">
      <WorkspaceHeader />
      <OverviewMetrics />
      <WorkspaceTabs />

      <ConvertPanel v-if="activeTab === 'convert'" />
      <LocalUploadPanel v-if="activeTab === 'localUpload'" />
      <DownloadPanel v-if="activeTab === 'download'" />
      <ConfigsPanel v-if="activeTab === 'configs'" />
      <RecordsPanel v-if="activeTab === 'records'" />
      <CloudSyncPanel v-if="activeTab === 'cloudSync'" />
      <AboutPanel v-if="activeTab === 'about'" />
      <div class="corner-notices">
        <UpdateBanner />
        <SyncTokenBanner />
      </div>
    </section>
    <GithubProxyDialog />
    <TaskProgressDialog />
    <TaskProgressBubble />
    <CloseConfirmDialog
      :open="closeConfirmOpen"
      @decide="applyCloseDecision"
      @cancel="closeConfirmOpen = false"
    />
    <DeleteConfigDialog />
  </main>
</template>
