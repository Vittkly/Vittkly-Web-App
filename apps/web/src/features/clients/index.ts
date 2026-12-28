export {
  getClientProfileById,
  listClientsWithSegments,
  recalculateCompanyClientSegments,
  updateClientManualSegment,
  type ClientDirectorySegmentsBundle,
  type ClientDirectorySummaryRow,
  type ClientHistoryOrderItem,
  type ClientHistoryQuoteItem,
  type ClientProfileData,
} from "./services/clients.repository";

export {
  loadClientsDirectoryPageAction,
  recalculateClientSegmentsAction,
  updateClientManualSegmentAction,
  type ClientProfileActionErrorCode,
  type LoadClientsDirectoryPageResult,
  type RecalculateClientSegmentsResult,
  type UpdateClientManualSegmentResult,
} from "./actions/client-profile.actions";

export {
  confirmClientImportAction,
  previewClientImportAction,
  type ClientImportActionErrorCode,
  type ConfirmClientImportActionResult,
  type PreviewClientImportActionResult,
} from "./actions/client-import.actions";

export {
  ClientImportModal,
  type ClientImportModalProps,
} from "./components/ClientImportModal";

export {
  ClientSegmentBadge,
  type ClientSegmentBadgeProps,
} from "./components/ClientSegmentBadge";
export {
  ClientSegmentChips,
  type ClientSegmentChipsProps,
  type ClientSegmentFilter,
} from "./components/ClientSegmentChips";
export {
  ClientProfileView,
  type ClientProfileViewProps,
} from "./components/ClientProfileView";
export {
  ClientsModulePage,
  type ClientsModulePageProps,
} from "./components/ClientsModulePage";
export {
  ClientDirectorySegmentsView,
  type ClientDirectorySegmentsViewProps,
} from "./components/ClientDirectorySegmentsView";
