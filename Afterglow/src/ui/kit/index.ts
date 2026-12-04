// The UI kit in one import: `import { Knob, Panel, roleStyle } from '../kit'`. Import
// `src/ui/kit/theme.css` once at the app entry; each component imports its own stylesheet.
//
// Before changing it: views (T14 to T17) import only from here, so a component renamed or
// removed here breaks them; add, do not rename.

export { Knob, type KnobProps, type KnobSize } from './Knob';
export { Fader, type FaderProps } from './Fader';
export { Meter, type MeterProps } from './Meter';
export { Button, IconButton, type ButtonProps, type IconButtonProps, type ButtonVariant, type ButtonSize } from './Button';
export { Toggle, type ToggleProps } from './Toggle';
export { Segmented, type SegmentedProps, type SegmentedOption } from './Segmented';
export { Select, type SelectProps, type SelectOption } from './Select';
export { Stepper, snapStep, type StepperProps } from './Stepper';
export { TextField, type TextFieldProps } from './TextField';
export { Pad, type PadProps } from './Pad';
export { Panel, Toolbar, ToolbarDivider, Tabs, TabPanel, type PanelProps, type ToolbarProps, type TabsProps, type TabItem, type TabPanelProps } from './Panel';
export { Tooltip, type TooltipProps } from './Tooltip';
export { Dialog, Sheet, focusables, type DialogProps } from './Dialog';
export { Menu, type MenuProps, type MenuItem } from './Menu';
export { ToastHost, toast, toasts, type ToastItem } from './Toast';
export { Spinner, Progress, type SpinnerProps, type ProgressProps } from './Progress';
export { Icon, ICONS, ICON_NAMES, type IconName, type IconProps } from './icons';
export { ParamGroup, type ParamGroupProps } from './ParamGroup';
export { controlFor, controlName, groupParams, type ParamControl, type ParamGroupSpec } from './paramLayout';
export { ROLE_LABELS, STATUS_TONES, roleStyle, toneStyle, roleColors, readToken, isRole, toneToken, type Tone, type StatusTone, type HueStyle } from './roles';
export * from './drag';
export { knobAngle, arcPath, polar } from './arc';
export { meterNorm, dbNorm, peakStep, newPeak, METER_MIN_DB, METER_MAX_DB, type PeakState } from './meterMath';
export { useValueGesture, type ValueGestureOptions, type GestureAxis } from './useValueGesture';
export { portalHost } from './portal';
