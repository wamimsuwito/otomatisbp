import React, { useState, useEffect } from "react";
import { Sidebar } from "./Sidebar";
import { DashboardCards } from "./DashboardCards";
import { ChartPanel } from "./ChartPanel";
import { SystemStatus } from "./SystemStatus";
import { RelayConfigView } from "./relay-config/RelayConfigView";
import { MixingSequenceConfig, MixingSequence } from "./MixingSequenceConfig";
import { SettingComPort } from "./SettingComPort";
import { JogingMaterial } from "./JogingMaterial";
import { SlumpCalibration } from "./SlumpCalibration";
import { JobMixFormula } from "./JobMixFormula";
import { UserManagement } from "./UserManagement";
import { DatabaseProduksi } from "./DatabaseProduksi";
import { PrintTiket } from "./PrintTiket";
import { DirectorDashboard } from "../director/DirectorDashboard";
import { TanpaOperator } from "./TanpaOperator";
import { DriverArmadaManagement } from "./DriverArmadaManagement";
import { CustomerManagement } from "./CustomerManagement";
import { CloudSyncPanel } from "./CloudSyncPanel";
import { MasterExportImportView } from "./MasterExportImportView";
import { DataVaultBackupPanel } from "../shared/DataVaultBackupPanel";
import { TelegramBotConfig } from "./TelegramBotConfig";
import { LaporanHarian } from "./LaporanHarian";
import { LiveMirroringWall } from "./LiveMirroringWall";
import { LiveMirrorPayload } from "../../lib/cloudMonitoring";
import { FRP_BRANCH_CATALOG, buildPlantDocId, buildStandardBpNaming, extractBpNumber } from "../../lib/commandCenterRegistry";
import { savePlantIdentity } from "../../lib/syncService";
import {
  Layout,
  Settings,
  AlertOctagon,
  Wrench,
  Compass,
  Globe,
  Building2,
  Save,
  CheckCircle2,
  Scale,
  KeyRound,
  ArrowLeft
} from "lucide-react";

interface BatchLog {
  id: string;
  recipeName: string;
  volume: number;
  timestamp: string;
  targets?: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  };
  actuals?: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  };
  mixingCycles?: number;
  slump?: string;
  siloSemen?: string;
  pelanggan?: string;
  lokasi?: string;
  noKendaraan?: string;
  sopir?: string;
  productionMode?: string;
  startTime?: string;
  endTime?: string;
  operatorName?: string;
  quarryPasir1?: string;
  quarryPasir2?: string;
  quarryBatu1?: string;
  quarryBatu2?: string;
}

interface FlowControlSetting {
  gateOnTime: number;
  gateOffTime: number;
}

type FlowControlGatesConfig = Record<'pasir1' | 'pasir2' | 'batu1' | 'batu2', FlowControlSetting>;

interface AdminDashboardProps {
  onLogout: () => void;
  logs: BatchLog[];
  mixingSequence: MixingSequence;
  setMixingSequence: React.Dispatch<React.SetStateAction<MixingSequence>>;
  activePins?: Record<string, boolean>;
  batchingPlantMode?: 'SYSTEM_1' | 'SYSTEM_2' | 'SYSTEM_3';
  setBatchingPlantMode?: (mode: 'SYSTEM_1' | 'SYSTEM_2' | 'SYSTEM_3') => void;
  flowControlGates?: FlowControlGatesConfig;
  setFlowControlGates?: (config: FlowControlGatesConfig) => void;
  waitingHopperEnabled?: boolean;
  setWaitingHopperEnabled?: (enabled: boolean) => void;
  waitingHopperPulseOn?: number;
  setWaitingHopperPulseOn?: React.Dispatch<React.SetStateAction<number>>;
  waitingHopperPulseOff?: number;
  setWaitingHopperPulseOff?: React.Dispatch<React.SetStateAction<number>>;
  waitingHopperWaterDelay?: number;
  setWaitingHopperWaterDelay?: React.Dispatch<React.SetStateAction<number>>;
  waitingHopperWaterPrecharge?: number;
  setWaitingHopperWaterPrecharge?: React.Dispatch<React.SetStateAction<number>>;
  operationMode?: 'SIMULASI' | 'PRODUKSI';
  setOperationMode?: (mode: 'SIMULASI' | 'PRODUKSI') => void;
  ticketingIntegrationMode?: 'TIKETING' | 'NON_TIKETING';
  setTicketingIntegrationMode?: (mode: 'TIKETING' | 'NON_TIKETING') => void;
  scaleCapacities?: { pasir: number; batu: number; aggregate?: number; semen: number; air: number; mixerGeometris?: number; mixerMaxMixing?: number };
  setScaleCapacities?: React.Dispatch<React.SetStateAction<any>>;
  companyName: string;
  setCompanyName: (name: string) => void;
  companyTagline: string;
  setCompanyTagline: (tagline: string) => void;
  companyLogo: string;
  setCompanyLogo: (logo: string) => void;
  batchingPlantName?: string;
  setBatchingPlantName?: (name: string) => void;
  batchingPlantCode?: string;
  setBatchingPlantCode?: (code: string) => void;
  jumlahSilo?: number;
  setJumlahSilo?: (num: number) => void;
  siloWeights?: number[];
  tanpaOperator?: boolean;
  setTanpaOperator?: (val: boolean) => void;
  truckPresenceRequired?: boolean;
  setTruckPresenceRequired?: (val: boolean) => void;
  driverDischargeRequired?: boolean;
  setDriverDischargeRequired?: (val: boolean) => void;
  minAirPressure?: number;
  setMinAirPressure?: (val: number) => void;
  pressureLimitEnabled?: boolean;
  setPressureLimitEnabled?: (val: boolean) => void;
  isTruckPresent?: boolean;
  setIsTruckPresent?: React.Dispatch<React.SetStateAction<boolean>>;
  driverBtnPressed?: boolean;
  setDriverBtnPressed?: React.Dispatch<React.SetStateAction<boolean>>;
  airPressure?: number;
  system2WeighingMethod?: 'kumulatif' | 'independen';
  setSystem2WeighingMethod?: React.Dispatch<React.SetStateAction<'kumulatif' | 'independen'>>;
  localLiveMirrorPayload?: LiveMirrorPayload | null;
  onBackToHmi?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onLogout,
  onBackToHmi,
  logs,
  mixingSequence,
  setMixingSequence,
  activePins,
  batchingPlantMode = 'SYSTEM_1',
  setBatchingPlantMode,
  system2WeighingMethod = 'independen',
  setSystem2WeighingMethod,
  flowControlGates,
  setFlowControlGates,
  waitingHopperEnabled = false,
  setWaitingHopperEnabled,
  waitingHopperPulseOn = 1.5,
  setWaitingHopperPulseOn,
  waitingHopperPulseOff = 1.5,
  setWaitingHopperPulseOff,
  waitingHopperWaterDelay = 3,
  setWaitingHopperWaterDelay,
  waitingHopperWaterPrecharge = 40,
  setWaitingHopperWaterPrecharge,
  operationMode = 'PRODUKSI',
  setOperationMode,
  ticketingIntegrationMode = 'TIKETING',
  setTicketingIntegrationMode,
  scaleCapacities,
  setScaleCapacities,
  companyName,
  setCompanyName,
  companyTagline,
  setCompanyTagline,
  companyLogo,
  setCompanyLogo,
  batchingPlantName = "BATCHING PLANT BP-01 PKU",
  setBatchingPlantName,
  batchingPlantCode = "PKU-BP#1",
  setBatchingPlantCode,
  jumlahSilo = 6,
  setJumlahSilo,
  siloWeights,
  tanpaOperator = false,
  setTanpaOperator,
  truckPresenceRequired = false,
  setTruckPresenceRequired,
  driverDischargeRequired = false,
  setDriverDischargeRequired,
  minAirPressure = 80.0,
  setMinAirPressure,
  pressureLimitEnabled = false,
  setPressureLimitEnabled,
  isTruckPresent = false,
  setIsTruckPresent,
  driverBtnPressed = false,
  setDriverBtnPressed,
  airPressure = 0.0,
  localLiveMirrorPayload = null
}) => {
  const [activeMenu, setActiveMenu] = useState(() => {
    const saved = localStorage.getItem("batching_plant_active_user");
    if (saved) {
      try {
        const u = JSON.parse(saved);
        if (u.jabatan?.toUpperCase() === "DIREKTUR") {
          return "Dashboard Direktur";
        }
      } catch (err) {}
    }
    return "Dashboard";
  });

  // Local plant identity form states linked to syncService
  const [plantIdState, setPlantIdState] = useState(() => localStorage.getItem("plant_id") || "PKU01");
  const [plantNameState, setPlantNameState] = useState(() => localStorage.getItem("plant_name") || "Pekanbaru");
  const [plantCompanyState, setPlantCompanyState] = useState(() => localStorage.getItem("plant_company") || "PT Farika Riau Perkasa");
  const [plantAddressState, setPlantAddressState] = useState(() => localStorage.getItem("plant_address") || "");
  const [bpNameInput, setBpNameInput] = useState(() => localStorage.getItem("batching_plant_name") || batchingPlantName || "BATCHING PLANT BP-01 PKU");
  const [bpCodeInput, setBpCodeInput] = useState(() => localStorage.getItem("batching_plant_code") || batchingPlantCode || "PKU-BP#1");
  const [bpNamingSavedMsg, setBpNamingSavedMsg] = useState<string | null>(null);
  const [systemSettingSavedMsg, setSystemSettingSavedMsg] = useState<string | null>(null);
  const [capacitySavedMsg, setCapacitySavedMsg] = useState<string | null>(null);
  const [companySavedMsg, setCompanySavedMsg] = useState<string | null>(null);
  const [plantIdentitySavedMsg, setPlantIdentitySavedMsg] = useState<string | null>(null);

  // Draft states for Setting -> Tipe Sistem & Hopper
  const defaultGates: FlowControlGatesConfig = {
    pasir1: { gateOnTime: 1000, gateOffTime: 1000 },
    pasir2: { gateOnTime: 1000, gateOffTime: 1000 },
    batu1: { gateOnTime: 1000, gateOffTime: 1000 },
    batu2: { gateOnTime: 1000, gateOffTime: 1000 },
  };
  const [draftBatchingMode, setDraftBatchingMode] = useState<'SYSTEM_1' | 'SYSTEM_2' | 'SYSTEM_3'>(batchingPlantMode);
  const [draftSystem2WeighingMethod, setDraftSystem2WeighingMethod] = useState<'kumulatif' | 'independen'>(system2WeighingMethod);
  const [draftFlowControlGates, setDraftFlowControlGates] = useState<FlowControlGatesConfig>(flowControlGates || defaultGates);
  const [draftWaitingHopperEnabled, setDraftWaitingHopperEnabled] = useState<boolean>(waitingHopperEnabled);
  const [draftWaitingHopperPulseOn, setDraftWaitingHopperPulseOn] = useState<number>(waitingHopperPulseOn);
  const [draftWaitingHopperPulseOff, setDraftWaitingHopperPulseOff] = useState<number>(waitingHopperPulseOff);
  const [draftWaitingHopperWaterDelay, setDraftWaitingHopperWaterDelay] = useState<number>(waitingHopperWaterDelay);
  const [draftWaitingHopperWaterPrecharge, setDraftWaitingHopperWaterPrecharge] = useState<number>(waitingHopperWaterPrecharge);
  const [draftOperationMode, setDraftOperationMode] = useState<'SIMULASI' | 'PRODUKSI'>(operationMode);
  const [draftTicketingIntegrationMode, setDraftTicketingIntegrationMode] = useState<'TIKETING' | 'NON_TIKETING'>(ticketingIntegrationMode);
  const [draftJumlahSilo, setDraftJumlahSilo] = useState<number>(jumlahSilo);

  useEffect(() => {
    setDraftBatchingMode(batchingPlantMode);
  }, [batchingPlantMode]);
  useEffect(() => {
    setDraftSystem2WeighingMethod(system2WeighingMethod);
  }, [system2WeighingMethod]);
  useEffect(() => {
    if (flowControlGates) setDraftFlowControlGates(flowControlGates);
  }, [flowControlGates]);
  useEffect(() => {
    setDraftWaitingHopperEnabled(waitingHopperEnabled);
  }, [waitingHopperEnabled]);
  useEffect(() => {
    setDraftWaitingHopperPulseOn(waitingHopperPulseOn);
  }, [waitingHopperPulseOn]);
  useEffect(() => {
    setDraftWaitingHopperPulseOff(waitingHopperPulseOff);
  }, [waitingHopperPulseOff]);
  useEffect(() => {
    setDraftWaitingHopperWaterDelay(waitingHopperWaterDelay);
  }, [waitingHopperWaterDelay]);
  useEffect(() => {
    setDraftWaitingHopperWaterPrecharge(waitingHopperWaterPrecharge);
  }, [waitingHopperWaterPrecharge]);
  useEffect(() => {
    setDraftOperationMode(operationMode);
  }, [operationMode]);
  useEffect(() => {
    setDraftTicketingIntegrationMode(ticketingIntegrationMode);
  }, [ticketingIntegrationMode]);
  useEffect(() => {
    setDraftJumlahSilo(jumlahSilo);
  }, [jumlahSilo]);

  const isSystemDirty =
    draftBatchingMode !== batchingPlantMode ||
    draftSystem2WeighingMethod !== system2WeighingMethod ||
    JSON.stringify(draftFlowControlGates) !== JSON.stringify(flowControlGates || defaultGates) ||
    draftWaitingHopperEnabled !== waitingHopperEnabled ||
    draftWaitingHopperPulseOn !== waitingHopperPulseOn ||
    draftWaitingHopperPulseOff !== waitingHopperPulseOff ||
    draftWaitingHopperWaterDelay !== waitingHopperWaterDelay ||
    draftWaitingHopperWaterPrecharge !== waitingHopperWaterPrecharge ||
    draftOperationMode !== operationMode ||
    draftTicketingIntegrationMode !== ticketingIntegrationMode ||
    draftJumlahSilo !== jumlahSilo;

  const handleSaveSystemSettings = () => {
    setBatchingPlantMode?.(draftBatchingMode);
    setSystem2WeighingMethod?.(draftSystem2WeighingMethod);
    setFlowControlGates?.(draftFlowControlGates);
    setWaitingHopperEnabled?.(draftWaitingHopperEnabled);
    setWaitingHopperPulseOn?.(draftWaitingHopperPulseOn);
    setWaitingHopperPulseOff?.(draftWaitingHopperPulseOff);
    setWaitingHopperWaterDelay?.(draftWaitingHopperWaterDelay);
    setWaitingHopperWaterPrecharge?.(draftWaitingHopperWaterPrecharge);
    setOperationMode?.(draftOperationMode);
    setTicketingIntegrationMode?.(draftTicketingIntegrationMode);
    setJumlahSilo?.(draftJumlahSilo);

    localStorage.setItem('batching_plant_mode', draftBatchingMode);
    localStorage.setItem('system2_weighing_method', draftSystem2WeighingMethod);
    localStorage.setItem('flow_control_gates_config', JSON.stringify(draftFlowControlGates));
    localStorage.setItem('waiting_hopper_enabled', draftWaitingHopperEnabled ? 'true' : 'false');
    localStorage.setItem('waiting_hopper_pulse_on', draftWaitingHopperPulseOn.toString());
    localStorage.setItem('waiting_hopper_pulse_off', draftWaitingHopperPulseOff.toString());
    localStorage.setItem('waiting_hopper_water_delay', draftWaitingHopperWaterDelay.toString());
    localStorage.setItem('waiting_hopper_water_precharge', draftWaitingHopperWaterPrecharge.toString());
    localStorage.setItem('operation_mode', draftOperationMode);
    localStorage.setItem('hmi_ticketing_integration_mode', draftTicketingIntegrationMode);
    localStorage.setItem('jumlah_silo', draftJumlahSilo.toString());
    window.dispatchEvent(new Event('batching_plant_mode_updated'));

    const msg = "Pengaturan Tipe Sistem & Hopper berhasil disimpan!";
    setSystemSettingSavedMsg(msg);
    setTimeout(() => {
      setSystemSettingSavedMsg((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  // Draft states for Setting -> Kapasitas Timbangan
  const getFallbackCap = () => ({
    pasir: batchingPlantMode === 'SYSTEM_3' ? 15000 : 5000,
    batu: batchingPlantMode === 'SYSTEM_3' ? 20000 : 5000,
    aggregate: 5000,
    semen: 2000,
    air: 1000,
    mixerGeometris: 4.0,
    mixerMaxMixing: 3.5,
  });
  const [draftCapacities, setDraftCapacities] = useState(scaleCapacities || getFallbackCap());

  useEffect(() => {
    if (scaleCapacities) {
      setDraftCapacities(scaleCapacities);
    }
  }, [scaleCapacities, batchingPlantMode]);

  const isCapacityDirty = JSON.stringify(draftCapacities) !== JSON.stringify(scaleCapacities || getFallbackCap());

  const handleSaveCapacities = () => {
    setScaleCapacities?.(draftCapacities);
    const msg = "Pengaturan Kapasitas Timbangan berhasil disimpan!";
    setCapacitySavedMsg(msg);
    setTimeout(() => {
      setCapacitySavedMsg((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  // Draft states for Pengaturan Perusahaan
  const [draftCompanyName, setDraftCompanyName] = useState(companyName);
  const [draftCompanyTagline, setDraftCompanyTagline] = useState(companyTagline);
  const [draftCompanyLogo, setDraftCompanyLogo] = useState(companyLogo);

  useEffect(() => {
    setDraftCompanyName(companyName);
  }, [companyName]);
  useEffect(() => {
    setDraftCompanyTagline(companyTagline);
  }, [companyTagline]);
  useEffect(() => {
    setDraftCompanyLogo(companyLogo);
  }, [companyLogo]);

  const isCompanyDirty =
    draftCompanyName !== companyName ||
    draftCompanyTagline !== companyTagline ||
    draftCompanyLogo !== companyLogo;

  const handleSaveCompanyProfile = () => {
    const cleanName = (draftCompanyName || "PT FARIKA RIAU PERKASA").trim();
    const cleanTagline = (draftCompanyTagline || "ONE STOP CONCRETE SOLUTION").trim();
    setCompanyName(cleanName);
    setCompanyTagline(cleanTagline);
    setCompanyLogo(draftCompanyLogo);
    setPlantCompanyState(cleanName);

    localStorage.setItem('company_name', cleanName);
    localStorage.setItem('company_tagline', cleanTagline);
    localStorage.setItem('plant_company', cleanName);
    if (draftCompanyLogo) {
      localStorage.setItem('company_logo', draftCompanyLogo);
    } else {
      localStorage.removeItem('company_logo');
    }
    window.dispatchEvent(new Event("plant_identity_updated"));

    const msg = "Profil & Logo Perusahaan berhasil disimpan!";
    setCompanySavedMsg(msg);
    setTimeout(() => {
      setCompanySavedMsg((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const [currentUser, setCurrentUser] = useState<any>(() => {
    const saved = localStorage.getItem("batching_plant_active_user");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (err) {}
    }
    return { nama: "Administrator", nik: "12001", jabatan: "Admin" };
  });

  // Keep state sync in case user is updated inside user management
  useEffect(() => {
    const handleSync = () => {
      const saved = localStorage.getItem("batching_plant_active_user");
      if (saved) {
        try {
          setCurrentUser(JSON.parse(saved));
        } catch (err) {}
      }
    };
    window.addEventListener("active_user_session_sync", handleSync);
    window.addEventListener("user_database_updated", handleSync);
    return () => {
      window.removeEventListener("active_user_session_sync", handleSync);
      window.removeEventListener("user_database_updated", handleSync);
    };
  }, []);

  const RESTRICTED_ADMIN_MENUS = [
    "Penamaan BP",
    "Manajemen User",
    "Pengaturan Perusahaan",
    "Pengaturan Plant",
    "Bot Telegram",
    "Tanpa Operator"
  ];

  // Helper to render Access Denied SCADA block
  const renderAccessDenied = (menuName: string) => {
    return (
      <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
        <div className="bg-[#150a0f]/90 border-2 border-rose-500/50 rounded-[6px] p-6 flex flex-col items-center justify-center text-center overflow-hidden max-w-md w-full shadow-[0_0_25px_rgba(239,68,68,0.2)] relative">
          {/* Neon border strip */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 via-pink-600 to-rose-500" />
          
          <div className="p-4 bg-rose-950/40 border border-rose-500/30 rounded-full text-rose-500 animate-pulse mb-4">
            <AlertOctagon size={32} />
          </div>

          <h4 className="text-xs font-sans font-black tracking-widest text-[#ef4444] uppercase">
            AKSES DITOLAK: PRIVILEGE ADMIN DIBUTUHKAN
          </h4>
          <span className="text-[8px] font-mono font-bold text-rose-300 bg-rose-950 border border-rose-800/40 px-2 py-0.5 mt-2 rounded uppercase tracking-wider">
            Otoritas Terbatas [ Operator ]
          </span>

          <div className="mt-5 p-3.5 bg-slate-950/95 border border-slate-900 rounded-md text-left w-full space-y-2.5">
            <div className="flex justify-between text-[10px] font-mono">
              <span className="text-slate-500 uppercase">Nama:</span>
              <span className="text-slate-200 font-bold uppercase">{currentUser?.nama || "Unknown User"}</span>
            </div>
            <div className="flex justify-between text-[10px] font-mono border-t border-slate-900 pt-2">
              <span className="text-slate-500 uppercase">NIK Karyawan:</span>
              <span className="text-cyan-400 font-bold">{currentUser?.nik || "12000"}</span>
            </div>
            <div className="flex justify-between text-[10px] font-mono border-t border-slate-900 pt-2">
              <span className="text-slate-500 uppercase">Status Role:</span>
              <span className="text-[#ef4444] font-extrabold uppercase">{currentUser?.jabatan || "Operator"}</span>
            </div>
          </div>

          <p className="text-[9.5px] font-mono text-slate-400 uppercase leading-relaxed mt-5">
            Akun Operator Anda dibatasi dan tidak diizinkan membuka menu "{menuName}". Setelan sensitif mesin PLC hanya dapat dimodifikasi oleh Administrator Utama.
          </p>
        </div>
      </div>
    );
  };

  // Calculate live statistics based on real HMI batch logs if any exist
  const totalBatch = logs.length;
  const totalVolume = logs.reduce((acc, curr) => acc + curr.volume, 0);

  // Helper for role based access validation
  const hasMenuAccess = (role: string, menuName: string): boolean => {
    const isUAdmin = role === "Admin" || role === "ADMIN";
    if (isUAdmin) return true; // ADMIN gets 100% full access

    if (role === "DIREKTUR") {
      return [
        "Dashboard Direktur", 
        "Mirroring Cabang",
        "Monitoring Plant", 
        "Database Produksi", 
        "Laporan Harian",
        "Monitoring Stok", 
        "Monitoring Armada", 
        "Alert Center"
      ].includes(menuName);
    }
    if (role === "SUPERVISOR") {
      return ["Dashboard", "Mirroring Cabang", "Database Produksi", "Laporan Harian", "Print Tiket"].includes(menuName);
    }
    if (role === "LOGISTIK") {
      return ["Dashboard", "Mirroring Cabang", "Database Produksi", "Laporan Harian", "Setting", "Joging Material"].includes(menuName);
    }
    if (role === "OPERATOR" || role === "Operator") {
      return !RESTRICTED_ADMIN_MENUS.includes(menuName);
    }
    return false; // Restrict by default
  };

  // Helper to render dynamic view based on sidebar selection
  const renderContent = () => {
    // Check access restriction
    const uRole = currentUser?.jabatan || "Operator";
    if (!hasMenuAccess(uRole, activeMenu)) {
      return renderAccessDenied(activeMenu);
    }

    switch (activeMenu) {
      case "Tanpa Operator":
        return (
          <TanpaOperator
            tanpaOperator={tanpaOperator}
            setTanpaOperator={setTanpaOperator || (() => {})}
            truckPresenceRequired={truckPresenceRequired}
            setTruckPresenceRequired={setTruckPresenceRequired || (() => {})}
            driverDischargeRequired={driverDischargeRequired}
            setDriverDischargeRequired={setDriverDischargeRequired || (() => {})}
            minAirPressure={minAirPressure}
            setMinAirPressure={setMinAirPressure || (() => {})}
            pressureLimitEnabled={pressureLimitEnabled}
            setPressureLimitEnabled={setPressureLimitEnabled || (() => {})}
            isTruckPresent={isTruckPresent}
            setIsTruckPresent={setIsTruckPresent || (() => {})}
            driverBtnPressed={driverBtnPressed}
            setDriverBtnPressed={setDriverBtnPressed || (() => {})}
            airPressure={airPressure}
            operationMode={operationMode}
          />
        );

      case "Bot Telegram":
        return (
          <TelegramBotConfig
            operationMode={operationMode}
            airPressure={airPressure}
            onReturnToHmi={onLogout}
          />
        );

      case "Dashboard Direktur":
        return <DirectorDashboard logs={logs} defaultTab="dashboard" />;

      case "Monitoring Plant":
        return <DirectorDashboard logs={logs} defaultTab="plants" />;

      case "Monitoring Stok":
        return <DirectorDashboard logs={logs} defaultTab="inventory" />;

      case "Monitoring Armada":
        return <DirectorDashboard logs={logs} defaultTab="fleets" />;

      case "Alert Center":
        return <DirectorDashboard logs={logs} defaultTab="alarms" />;

      case "Dashboard":
        return (
          <div className="flex-1 flex flex-col gap-4 min-h-0 overflow-hidden">
            {/* Top Stat Level Cards */}
            <DashboardCards
              totalBatch={totalBatch}
              totalVolume={totalVolume}
              totalCustomer={totalBatch > 0 ? 1 : 0}
              isSystemOnline={true}
            />

            {/* Middle Graphs/Chart row */}
            <ChartPanel logs={logs} />

            {/* Bottom Status panel */}
            <SystemStatus username={currentUser?.nama || "Guest Operator"} role={currentUser?.jabatan || "Operator"} />
          </div>
        );

      case "Penamaan BP":
        return (
          <div className="flex-1 bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-6 flex flex-col justify-between overflow-y-auto scrollbar-thin">
            <div className="space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5 text-[#00e5ff]">
                  <Settings size={20} className="animate-spin" style={{ animationDuration: '8s' }} />
                  <h4 className="text-sm font-sans font-black tracking-widest uppercase">
                    PENGATURAN PENAMAAN BATCHING PLANT
                  </h4>
                </div>
                <span className="text-[9px] font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2.5 py-1 rounded uppercase">
                  SIAP DIEDIT &amp; TERSINKRON KE MONITOR UTAMA
                </span>
              </div>

              <p className="text-[10px] font-mono text-slate-400 uppercase leading-relaxed">
                Ubah nama perusahaan, nama batching plant, kode unit BP, serta identitas lokasi yang ditampilkan pada Header Monitor Utama (Layar 1), Bukti Timbang, Android Monitoring, dan FRP Command Center Kantor Pusat.
              </p>

              {/* Preset Cepat Cabang FRP & Nomor Unit BP */}
              <div className="bg-[#050914] border border-cyan-500/30 rounded-[5px] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[9.5px] font-sans font-black text-[#00ffd0] uppercase tracking-wider">
                    PILIH CEPAT CABANG &amp; NOMOR UNIT BP (STANDAR FRP COMMAND CENTER)
                  </span>
                  <span className="text-[8.5px] font-mono text-slate-400 uppercase">
                    Otomatis menyamakan format penamaan lintas cabang
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FRP_BRANCH_CATALOG.map((preset) => {
                    const isSelectedBranch = (plantNameState || "").trim().toUpperCase() === preset.branchName;
                    return (
                      <button
                        key={preset.branchName}
                        type="button"
                        onClick={() => {
                          const curNum = extractBpNumber(bpCodeInput || "BP#1");
                          const std = buildStandardBpNaming(preset.branchName, curNum);
                          setPlantNameState(std.branchName);
                          setBpCodeInput(std.bpCodeFull);
                          setBpNameInput(std.bpFullName);
                          setPlantIdState(std.plantId);
                          setBpNamingSavedMsg(null);
                        }}
                        className={`px-2.5 py-1 rounded text-[9.5px] font-mono font-bold uppercase border transition-all cursor-pointer ${
                          isSelectedBranch
                            ? "bg-cyan-500/25 border-cyan-400 text-[#00ffd0]"
                            : "bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-500/40"
                        }`}
                      >
                        {preset.branchName} ({preset.prefix})
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <span className="text-[9px] font-mono text-slate-400 uppercase">Nomor Unit BP di Cabang Ini:</span>
                  {[1, 2, 3, 4, 5, 6].map((num) => {
                    const curNum = extractBpNumber(bpCodeInput || "BP#1");
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          const std = buildStandardBpNaming(plantNameState || "PEKANBARU", num);
                          setPlantNameState(std.branchName);
                          setBpCodeInput(std.bpCodeFull);
                          setBpNameInput(std.bpFullName);
                          setPlantIdState(std.plantId);
                          setBpNamingSavedMsg(null);
                        }}
                        className={`px-2.5 py-1 rounded text-[9.5px] font-mono font-black uppercase border cursor-pointer ${
                          curNum === num
                            ? "bg-amber-500/25 border-amber-400 text-amber-300"
                            : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
                        }`}
                      >
                        BP#{num}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] font-sans font-bold text-slate-300 uppercase">
                    Nama Perusahaan
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCompanyName(val);
                      setPlantCompanyState(val);
                      localStorage.setItem('company_name', val);
                      setBpNamingSavedMsg(null);
                    }}
                    placeholder="CONTOH: PT FARIKA RIAU PERKASA"
                    className="bg-[#05080e] border border-slate-700 focus:border-[#00ffd0] hover:border-slate-600 text-slate-100 p-2.5 rounded-[4px] text-xs font-mono font-bold uppercase outline-none transition-all"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] font-sans font-bold text-[#00ffd0] uppercase">
                    Nama Batching Plant (Header Monitor Utama)
                  </label>
                  <input
                    type="text"
                    value={bpNameInput}
                    onChange={(e) => {
                      setBpNameInput(e.target.value);
                      setBpNamingSavedMsg(null);
                    }}
                    placeholder="CONTOH: BATCHING PLANT BP-01 PKU"
                    className="bg-[#05080e] border border-cyan-800/70 focus:border-[#00ffd0] hover:border-cyan-600 text-[#00ffd0] p-2.5 rounded-[4px] text-xs font-mono font-black uppercase outline-none transition-all"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] font-sans font-bold text-slate-300 uppercase">
                    Slogan / Subjudul Perusahaan
                  </label>
                  <input
                    type="text"
                    value={companyTagline}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCompanyTagline(val);
                      localStorage.setItem('company_tagline', val);
                      setBpNamingSavedMsg(null);
                    }}
                    placeholder="CONTOH: ONE STOP CONCRETE SOLUTION"
                    className="bg-[#05080e] border border-slate-700 focus:border-[#00ffd0] hover:border-slate-600 text-slate-200 p-2.5 rounded-[4px] text-xs font-mono font-bold uppercase outline-none transition-all"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[9px] font-sans font-bold text-amber-400 uppercase">
                      Kode Unit BP (Badge &amp; Tiket)
                    </label>
                    <input
                      type="text"
                      value={bpCodeInput}
                      onChange={(e) => {
                        setBpCodeInput(e.target.value);
                        setBpNamingSavedMsg(null);
                      }}
                      placeholder="CONTOH: PKU-BP#1"
                      className="bg-[#05080e] border border-slate-700 focus:border-amber-400 hover:border-slate-600 text-amber-400 p-2.5 rounded-[4px] text-xs font-mono font-black uppercase outline-none transition-all"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[9px] font-sans font-bold text-slate-300 uppercase">
                      Lokasi / Cabang Plant
                    </label>
                    <input
                      type="text"
                      value={plantNameState}
                      onChange={(e) => {
                        setPlantNameState(e.target.value);
                        setBpNamingSavedMsg(null);
                      }}
                      placeholder="CONTOH: PEKANBARU"
                      className="bg-[#05080e] border border-slate-700 focus:border-[#00ffd0] hover:border-slate-600 text-slate-200 p-2.5 rounded-[4px] text-xs font-mono font-bold uppercase outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* Pratinjau Header Monitor Utama */}
              <div className="bg-[#05080e]/90 border border-slate-800 rounded-[5px] p-3.5 space-y-2">
                <span className="text-[8.5px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
                  Pratinjau Header Monitor Utama (Layar 1):
                </span>
                <div className="flex items-center justify-between bg-[#0c1220] border border-slate-800 rounded px-3.5 py-2.5 gap-3 flex-wrap">
                  <div className="flex flex-col text-left">
                    <span className="text-[11px] font-sans font-black tracking-widest text-[#00e5ff] uppercase leading-none">
                      {companyName || "PT FARIKA RIAU PERKASA"}
                    </span>
                    <span className="text-[8px] font-mono font-bold text-slate-400 uppercase mt-1 leading-none">
                      {companyTagline || "ONE STOP CONCRETE SOLUTION"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono font-black text-[#00ffd0] uppercase bg-cyan-950/60 border border-cyan-500/30 px-2.5 py-1 rounded">
                      {bpNameInput || "BATCHING PLANT BP-01 PKU"}
                    </span>
                    <span className="text-[9px] font-mono font-black text-slate-200 bg-slate-800 border border-slate-700 px-2 py-1 rounded uppercase">
                      {bpCodeInput || "PKU-BP#1"}
                    </span>
                  </div>
                </div>
                <div className="text-[9px] font-mono text-emerald-300/90 bg-emerald-950/30 border border-emerald-500/25 rounded px-3 py-1.5 flex items-center justify-between flex-wrap gap-2">
                  <span>
                    Acuan Android &amp; Command Center → Cabang: <strong>{(plantNameState || "PEKANBARU").trim().toUpperCase()}</strong>
                  </span>
                  <span>
                    Label Unit: <strong>{((bpCodeInput || "PKU-BP#1").trim().toUpperCase()).slice(-4)}</strong>
                  </span>
                  <span>
                    ID Cloud: <strong className="text-amber-300">{buildPlantDocId(plantNameState || "PEKANBARU", bpCodeInput || "PKU-BP#1")}</strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-wrap pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const cleanCompany = (companyName || "PT FARIKA RIAU PERKASA").trim();
                    const cleanTagline = (companyTagline || "ONE STOP CONCRETE SOLUTION").trim();
                    const cleanBpName = (bpNameInput || "BATCHING PLANT BP-01 PKU").trim();
                    const cleanBpCode = (bpCodeInput || "PKU-BP#1").trim();
                    const cleanPlantLoc = (plantNameState || "Pekanbaru").trim();

                    setCompanyName(cleanCompany);
                    setCompanyTagline(cleanTagline);
                    setBpNameInput(cleanBpName);
                    setBpCodeInput(cleanBpCode);
                    setPlantCompanyState(cleanCompany);
                    setPlantNameState(cleanPlantLoc);
                    setBatchingPlantName?.(cleanBpName);
                    setBatchingPlantCode?.(cleanBpCode);

                    localStorage.setItem('company_name', cleanCompany);
                    localStorage.setItem('company_tagline', cleanTagline);
                    localStorage.setItem('batching_plant_name', cleanBpName);
                    localStorage.setItem('batching_plant_code', cleanBpCode);
                    localStorage.setItem('plant_company', cleanCompany);
                    localStorage.setItem('plant_name', cleanPlantLoc);
                    localStorage.setItem('plant_registered', 'true');

                    savePlantIdentity({
                      plantCompany: cleanCompany,
                      plantId: plantIdState,
                      plantName: cleanPlantLoc,
                      plantAddress: plantAddressState,
                      registeredAt: new Date().toISOString()
                    });

                    window.dispatchEvent(new Event("plant_identity_updated"));
                    setBpNamingSavedMsg(`Penamaan tersimpan: "${cleanBpName}" (${cleanBpCode})`);
                  }}
                  className="bg-[#00ffd0]/15 hover:bg-[#00ffd0]/25 border border-[#00ffd0]/50 hover:border-[#00ffd0] text-[#00ffd0] font-sans font-black text-[10px] tracking-widest uppercase px-5 py-2.5 rounded transition-all cursor-pointer shadow-[0_0_12px_rgba(0,255,208,0.15)]"
                >
                  SIMPAN PENAMAAN BATCHING PLANT
                </button>

                {bpNamingSavedMsg && (
                  <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-3 py-2 rounded uppercase">
                    ✓ {bpNamingSavedMsg}
                  </span>
                )}
              </div>
            </div>

            <div className="bg-[#071520]/60 border border-cyan-500/30 rounded-[4px] p-3 flex items-start gap-2.5 mt-4">
              <Building2 size={16} className="text-[#00e5ff] shrink-0 mt-0.5" />
              <div className="flex flex-col text-left">
                <span className="text-[9.5px] font-sans font-black text-[#00e5ff] uppercase">SINKRONISASI IDENTITAS PLANT AKTIF</span>
                <span className="text-[8.5px] font-mono text-slate-400 uppercase mt-1 leading-relaxed">
                  Perubahan penamaan disimpan secara lokal di perangkat dan otomatis memperbarui header Monitor Utama, Dashboard Admin, serta header cetak Bukti Timbang.
                </span>
              </div>
            </div>
          </div>
        );

      case "Job Mix Formula":
        return (
          <JobMixFormula />
        );

      case "Manajemen User":
        return (
          <UserManagement />
        );

      case "Driver dan Armada":
        return (
          <DriverArmadaManagement />
        );

      case "Daftar Pelanggan":
        return (
          <CustomerManagement />
        );

      case "Export & Import Data":
        return (
          <MasterExportImportView />
        );

      case "Urutan Mixing":
        return (
          <MixingSequenceConfig
            mixingSequence={mixingSequence}
            setMixingSequence={setMixingSequence}
          />
        );

      case "Pengaturan Relay & Pintu Mixer":
        return <RelayConfigView activePins={activePins} />;

      case "Setting Com dan Port":
        return (
          <SettingComPort />
        );

      case "Joging Material":
        return (
          <JogingMaterial />
        );

      case "Setting":
        return (
          <div className="flex-1 bg-[#0b1329]/85 border border-[#1e293b]/80 rounded-[6px] p-6 flex flex-col justify-between overflow-y-auto scrollbar-thin">
            <div className="space-y-6">
              {/* Header Title */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3 flex-wrap">
                <div className="flex items-center gap-2.5 text-[#00ffd0]">
                  <Settings size={20} className="animate-pulse" />
                  <h4 className="text-sm font-sans font-black tracking-widest uppercase">
                    PENGATURAN TIPE SISTEM BATCHING PLANT
                  </h4>
                </div>
                <span className="text-[9.5px] font-mono font-bold text-slate-400 uppercase px-2.5 py-1 rounded bg-[#05080e] border border-slate-800">
                  Tipe Sistem &amp; Hopper
                </span>
              </div>

              <p className="text-[10px] font-mono text-slate-400 uppercase leading-relaxed max-w-2xl">
                Konfigurasi ini menentukan diagram SCADA, jalur pipa timbangan, rute konveyor, sensor loadcell sisa berat material, serta logika penimbangan aggregate paralel/serial dan kendali pulse flow gate.
              </p>

              {/* System Selector Card */}
              <div className="bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] p-4 space-y-4">
                <div className="flex flex-col gap-1.5 max-w-md">
                  <label className="text-[9.5px] font-sans font-black text-cyan-400 uppercase">
                    PILIH TIPE ARSITEKTUR WEIGHING:
                  </label>
                  <select
                    value={draftBatchingMode}
                    onChange={(e) => {
                      const modeVal = e.target.value as 'SYSTEM_1' | 'SYSTEM_2' | 'SYSTEM_3';
                      setDraftBatchingMode(modeVal);
                      setSystemSettingSavedMsg(null);
                    }}
                    className="bg-[#0a0f18] border border-cyan-800/60 hover:border-cyan-400 text-slate-200 p-2 rounded-[4px] text-xs font-mono font-bold uppercase transition-colors outline-none cursor-pointer"
                  >
                    <option value="SYSTEM_1">SYSTEM 1: DUAL AGGREGATE SCALE (Terpisah / Paralel)</option>
                    <option value="SYSTEM_2">SYSTEM 2: SINGLE AGGREGATE SCALE (Pasir Tuntas → Batu Tuntas Serial)</option>
                    <option value="SYSTEM_3">SYSTEM 3: BIN LOADCELL LOSS-IN-WEIGHT (Sisa Berat / Pulse Flow Gate Serial)</option>
                  </select>
                </div>

                {/* Explanation block of chosen system */}
                <div className="p-3 bg-slate-900/30 border border-slate-850/55 rounded text-[10px] font-mono uppercase space-y-1.5 leading-relaxed">
                  <span className="text-[#00ffd0] font-bold">DESKRIPSI INTEGRASI SISTEM:</span>
                  {draftBatchingMode === 'SYSTEM_1' && (
                    <p className="text-slate-400">
                      Sistem Multi-Hopper 2 Pintu Discharge (Pasir 2 Pintu &amp; Batu 2 Pintu). Pintu 1 buka hingga turun 50% (atau otomatis pindah ke Pintu 2 jika aliran terhenti/stagnan). Pada sisa 20% target, kedua pintu terbuka bersamaan disertai Vibrator (3 detik ON / 1 detik OFF) hingga kosong (≤ 20 kg aggregate; ≤ 5 kg/L semen &amp; air).
                    </p>
                  )}
                  {draftBatchingMode === 'SYSTEM_2' && (
                    <p className="text-slate-400">
                      {draftSystem2WeighingMethod === 'kumulatif'
                        ? 'Sistem 1 Timbangan Aggregate KUMULATIF (Pasir + Batu digabung dalam 1 hopper). Gate dibuka berurutan P1 → P2 → B1 → B2 hingga batas 1 Kapasitas Timbangan Aggregate lalu di-discharge sekaligus. Jika total melebihi kapasitas Aggregate, otomatis dipecah multi-tahap (Opsi A).'
                        : 'Sistem 1 Timbangan Aggregate INDEPENDENT / Serial (Tidak Tercampur). Penimbangan selalu mendahulukan Pasir saja sampai selesai total (mengacu Kapasitas Timbangan Pasir) dan di-discharge hingga kosong (0 kg), baru dilanjutkan menimbang Batu sampai selesai (mengacu Kapasitas Timbangan Batu).'}
                    </p>
                  )}
                  {draftBatchingMode === 'SYSTEM_3' && (
                    <p className="text-slate-400">
                      Sistem Loss-In-Weight. Aggregate didefinisikan per grup (Grup Pasir &amp; Batu). Berat material di dalam bin dibaca langsung oleh loadcell penyangga. Berat awal berkurang saat pintu gate dibuka secara berdenyut (Pulse Flow Gate ON/OFF) langsung menuju sabuk conveyor.
                    </p>
                  )}
                </div>
              </div>

              {/* Sub-mode selector EXCLUSIVELY for System 2: INDEPENDENT vs KUMULATIF */}
              {draftBatchingMode === 'SYSTEM_2' && (
                <div className="bg-[#060a12]/80 border border-amber-500/35 rounded-[5px] p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-amber-500/20 pb-2 flex-wrap gap-2">
                    <span className="text-[10px] font-sans font-black text-amber-300 uppercase tracking-wider">
                      METODE PENIMBANGAN AGGREGATE (KHUSUS SYSTEM 2)
                    </span>
                    <span className={`px-2 py-0.5 rounded border text-[8.5px] font-mono font-black uppercase ${
                      draftSystem2WeighingMethod === 'kumulatif'
                        ? 'bg-cyan-500/15 border-cyan-400/45 text-[#00ffd0]'
                        : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                    }`}>
                      {draftSystem2WeighingMethod === 'kumulatif'
                        ? 'KUMULATIF • 1 KAPASITAS AGGREGATE'
                        : 'INDEPENDENT • KAPASITAS TERPISAH'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftSystem2WeighingMethod('independen');
                        setSystemSettingSavedMsg(null);
                      }}
                      className={`text-left p-3 rounded-[5px] border transition-all cursor-pointer space-y-1.5 ${
                        draftSystem2WeighingMethod === 'independen'
                          ? 'bg-amber-500/15 border-amber-400 shadow-[0_0_14px_rgba(245,158,11,0.2)]'
                          : 'bg-[#080d18] border-slate-800 hover:border-slate-600 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10.5px] font-sans font-black uppercase tracking-wider ${
                          draftSystem2WeighingMethod === 'independen' ? 'text-amber-300' : 'text-slate-300'
                        }`}>
                          1. INDEPENDENT (TERPISAH)
                        </span>
                        <span className={`w-2.5 h-2.5 rounded-full border ${
                          draftSystem2WeighingMethod === 'independen'
                            ? 'bg-amber-400 border-amber-200 shadow-[0_0_8px_#fbbf24]'
                            : 'bg-slate-900 border-slate-600'
                        }`} />
                      </div>
                      <p className="text-[9.5px] font-mono text-slate-300 normal-case leading-relaxed">
                        Seperti yang berjalan sekarang: <strong className="text-[#00ffd0]">Pasir ditimbang tuntas</strong> &rarr; dump hingga 0 kg &rarr; baru <strong className="text-amber-300">Batu ditimbang tuntas</strong> &rarr; dump hingga 0 kg. Kapasitas Pasir dan Batu tetap terpisah.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDraftSystem2WeighingMethod('kumulatif');
                        setSystemSettingSavedMsg(null);
                      }}
                      className={`text-left p-3 rounded-[5px] border transition-all cursor-pointer space-y-1.5 ${
                        draftSystem2WeighingMethod === 'kumulatif'
                          ? 'bg-cyan-500/15 border-[#00ffd0] shadow-[0_0_14px_rgba(0,255,208,0.2)]'
                          : 'bg-[#080d18] border-slate-800 hover:border-slate-600 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10.5px] font-sans font-black uppercase tracking-wider ${
                          draftSystem2WeighingMethod === 'kumulatif' ? 'text-[#00ffd0]' : 'text-slate-300'
                        }`}>
                          2. KUMULATIF (GABUNG 1 TIMBANGAN)
                        </span>
                        <span className={`w-2.5 h-2.5 rounded-full border ${
                          draftSystem2WeighingMethod === 'kumulatif'
                            ? 'bg-[#00ffd0] border-cyan-200 shadow-[0_0_8px_#00ffd0]'
                            : 'bg-slate-900 border-slate-600'
                        }`} />
                      </div>
                      <p className="text-[9.5px] font-mono text-slate-300 normal-case leading-relaxed">
                        <strong className="text-[#00ffd0]">Pasir (P1 &rarr; P2) &amp; Batu (B1 &rarr; B2)</strong> ditimbang berurutan ditumpuk di 1 timbangan yang sama memakai <strong className="text-amber-300">1 Kapasitas Aggregate</strong> lalu dump sekaligus. Jika total &gt; kapasitas, otomatis multi-tahap (isi penuh &rarr; dump &rarr; lanjut sisa).
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* Config fields for System 3 if selected */}
              {draftBatchingMode === 'SYSTEM_3' && (
                <div className="bg-[#060a12]/80 border border-cyan-900/40 rounded-[5px] p-4 space-y-4">
                  <div className="border-b border-cyan-950/70 pb-2">
                    <span className="text-[10px] font-sans font-black text-rose-400 uppercase tracking-wider block">
                      PENGATURAN PULSE FLOW GATE CONTROL (SYSTEM 3)
                    </span>
                    <span className="text-[8.5px] font-mono text-slate-500 uppercase block mt-1">
                      Durasi katup solenoid ON (membuka) dan OFF (menutup sementara) untuk mencegah overload conveyor.
                    </span>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {(['pasir1', 'pasir2', 'batu1', 'batu2'] as const).map((key) => {
                      const gateLabel = key === 'pasir1' ? 'GATE PASIR 1' :
                                        key === 'pasir2' ? 'GATE PASIR 2' :
                                        key === 'batu1' ? 'GATE BATU 1' : 'GATE BATU 2';
                      return (
                        <div key={key} className="p-3 bg-slate-950 rounded border border-slate-900 flex flex-col gap-2.5">
                          <span className="text-[9px] font-sans font-black text-slate-400 block border-b border-slate-900 pb-1">{gateLabel}</span>
                          
                          <div className="flex flex-col gap-1">
                            <span className="text-[8px] font-mono text-slate-500 font-bold uppercase">Gate ON (ms)</span>
                            <input
                              type="number"
                              min="100"
                              max="15000"
                              step="50"
                              value={draftFlowControlGates[key].gateOnTime}
                              onChange={(e) => {
                                const val = Math.max(100, parseInt(e.target.value) || 0);
                                setDraftFlowControlGates({
                                  ...draftFlowControlGates,
                                  [key]: {
                                    ...draftFlowControlGates[key],
                                    gateOnTime: val
                                  }
                                });
                                setSystemSettingSavedMsg(null);
                              }}
                              className="bg-[#05080e] border border-slate-800 hover:border-cyan-800 text-emerald-400 text-xs font-mono font-bold p-1 px-1.5 rounded outline-none"
                            />
                          </div>

                          <div className="flex flex-col gap-1">
                            <span className="text-[8px] font-mono text-slate-500 font-bold uppercase">Gate OFF (ms)</span>
                            <input
                              type="number"
                              min="100"
                              max="15000"
                              step="50"
                              value={draftFlowControlGates[key].gateOffTime}
                              onChange={(e) => {
                                const val = Math.max(100, parseInt(e.target.value) || 0);
                                setDraftFlowControlGates({
                                  ...draftFlowControlGates,
                                  [key]: {
                                    ...draftFlowControlGates[key],
                                    gateOffTime: val
                                  }
                                });
                                setSystemSettingSavedMsg(null);
                              }}
                              className="bg-[#05080e] border border-slate-800 hover:border-cyan-800 text-rose-400 text-xs font-mono font-bold p-1 px-1.5 rounded outline-none"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* System Waiting Hopper Settings */}
              <div className="bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2 flex-wrap gap-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-sans font-black text-[#00ffd0] uppercase tracking-wider">
                      SISTEM WAITING HOPPER CONFIGURATION
                    </span>
                    <span className="text-[8.5px] font-mono text-slate-500 uppercase">
                      Konfigurasi penyangga aggregate sementara di atas twin-shaft mixer (Chute/Waiting Hopper).
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftWaitingHopperEnabled(!draftWaitingHopperEnabled);
                      setSystemSettingSavedMsg(null);
                    }}
                    className={`text-[9px] font-black px-3 py-1 rounded transition-all cursor-pointer select-none leading-none ${
                      draftWaitingHopperEnabled 
                        ? 'bg-[#00ffd0] hover:bg-[#00e5ff] text-black font-mono font-black' 
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-400 font-mono font-bold'
                    }`}
                  >
                    {draftWaitingHopperEnabled ? 'AKTIF (ENABLED)' : 'BYPASS (NORMAL)'}
                  </button>
                </div>

                {draftWaitingHopperEnabled && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[9px] font-sans font-medium">
                    {/* Gate Pulse ON Time */}
                    <div className="p-3 bg-slate-950 rounded border border-slate-900 flex flex-col gap-2">
                      <div className="flex justify-between text-slate-400 border-b border-slate-900/50 pb-1 items-center select-none">
                        <span className="font-bold">PULSA VALVE ON</span>
                        <span className="text-[#00ffd0] font-black font-mono text-xs">{draftWaitingHopperPulseOn}s</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperPulseOn(p => Math.max(0.5, parseFloat((p - 0.5).toFixed(1))));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >-</button>
                        <input 
                          type="range" min="0.5" max="5" step="0.5"
                          value={draftWaitingHopperPulseOn} 
                          onChange={(e) => {
                            setDraftWaitingHopperPulseOn(parseFloat(e.target.value));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="flex-1 accent-[#00ffd0] h-1 bg-slate-900 rounded appearance-none cursor-pointer"
                        />
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperPulseOn(p => Math.min(5, parseFloat((p + 0.5).toFixed(1))));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >+</button>
                      </div>
                    </div>

                    {/* Gate Pulse OFF Time */}
                    <div className="p-3 bg-slate-950 rounded border border-slate-900 flex flex-col gap-2">
                      <div className="flex justify-between text-slate-400 border-b border-slate-900/50 pb-1 items-center select-none">
                        <span className="font-bold">PULSA VALVE OFF</span>
                        <span className="text-[#00ffd0] font-black font-mono text-xs">{draftWaitingHopperPulseOff}s</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperPulseOff(p => Math.max(0.5, parseFloat((p - 0.5).toFixed(1))));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >-</button>
                        <input 
                          type="range" min="0.5" max="5" step="0.5"
                          value={draftWaitingHopperPulseOff} 
                          onChange={(e) => {
                            setDraftWaitingHopperPulseOff(parseFloat(e.target.value));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="flex-1 accent-[#00ffd0] h-1 bg-slate-900 rounded appearance-none cursor-pointer"
                        />
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperPulseOff(p => Math.min(5, parseFloat((p + 0.5).toFixed(1))));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >+</button>
                      </div>
                    </div>

                    {/* Delay After Water Discharge */}
                    <div className="p-3 bg-slate-950 rounded border border-slate-900 flex flex-col gap-2">
                      <div className="flex justify-between text-slate-400 border-b border-slate-900/50 pb-1 items-center select-none">
                        <span className="font-bold">JEDA SETELAH AIR TUANG (SELESAI)</span>
                        <span className="text-[#00ffd0] font-black font-mono text-xs">{draftWaitingHopperWaterDelay}s</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperWaterDelay(p => Math.max(1, p - 1));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >-</button>
                        <input 
                          type="range" min="1" max="15" step="1"
                          value={draftWaitingHopperWaterDelay} 
                          onChange={(e) => {
                            setDraftWaitingHopperWaterDelay(parseInt(e.target.value));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="flex-1 accent-[#00ffd0] h-1 bg-slate-900 rounded appearance-none cursor-pointer"
                        />
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperWaterDelay(p => Math.min(15, p + 1));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >+</button>
                      </div>
                    </div>

                    {/* Water Precharge Percentage */}
                    <div className="p-3 bg-slate-950 rounded border border-slate-900 flex flex-col gap-2">
                      <div className="flex justify-between text-slate-400 border-b border-slate-900/50 pb-1 items-center select-none">
                        <span className="font-bold">VOLUME AIR PRECHARGE</span>
                        <span className="text-[#00ffd0] font-black font-mono text-xs">{draftWaitingHopperWaterPrecharge}%</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperWaterPrecharge(p => Math.max(10, p - 5));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >-</button>
                        <input 
                          type="range" min="10" max="100" step="5"
                          value={draftWaitingHopperWaterPrecharge} 
                          onChange={(e) => {
                            setDraftWaitingHopperWaterPrecharge(parseInt(e.target.value));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="flex-1 accent-[#00ffd0] h-1 bg-slate-900 rounded appearance-none cursor-pointer"
                        />
                        <button 
                          type="button"
                          onClick={() => {
                            setDraftWaitingHopperWaterPrecharge(p => Math.min(100, p + 5));
                            setSystemSettingSavedMsg(null);
                          }}
                          className="w-5 h-5 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-xs select-none"
                        >+</button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* SENSOR LOADCELL / OPERATIONAL MODE */}
              <div className="bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2 flex-wrap gap-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-sans font-black text-rose-400 uppercase tracking-wider">
                      MODE OPERASI SISTEM HMI
                    </span>
                    <span className="text-[8.5px] font-mono text-slate-500 uppercase">
                      PILIH SUMBER DATA VISUALISASI FILLING/LEVEL TIMBAGAN (LOADCELL SIMULATOR / HARDWARE NYATA).
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftOperationMode('SIMULASI');
                        setSystemSettingSavedMsg(null);
                      }}
                      className={`text-[9.5px] font-black px-3 py-1 rounded transition-all cursor-pointer select-none font-mono ${
                        draftOperationMode === 'SIMULASI'
                          ? 'bg-amber-500 hover:bg-amber-400 text-black font-black'
                          : 'bg-[#121c32] hover:bg-slate-800 text-slate-400 border border-slate-800 font-bold'
                      }`}
                    >
                      SIMULASI (SIMULATOR)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftOperationMode('PRODUKSI');
                        setSystemSettingSavedMsg(null);
                      }}
                      className={`text-[9.5px] font-black px-3 py-1 rounded transition-all cursor-pointer select-none font-mono ${
                        draftOperationMode === 'PRODUKSI'
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-black font-black'
                          : 'bg-[#121c32] hover:bg-slate-800 text-slate-400 border border-slate-800 font-bold'
                      }`}
                    >
                      PRODUKSI NYATA (LOADCELL)
                    </button>
                  </div>
                </div>

                 <div className="p-3 bg-slate-900/30 border border-slate-850/55 rounded text-[10px] font-mono uppercase space-y-1.5 leading-relaxed">
                  <span className="text-cyan-400 font-bold col-span-full">DESKRIPSI SUMBER DATA OPERASIONAL:</span>
                  {draftOperationMode === 'SIMULASI' ? (
                    <p className="text-slate-400 normal-case leading-normal mt-1">
                      Sistem menggunakan simulator berat timbangan &amp; sensor virtual (tanpa loadcell fisik), namun <strong className="text-amber-300">seluruh 27 output relai Kontroler tetap aktif dan bekerja secara nyata melalui kabel USB</strong> di mode Auto, Semi Auto, Manual, maupun Panel Mimic.
                    </p>
                  ) : (
                    <p className="text-slate-400 normal-case leading-normal mt-1">
                      Sistem membaca berat aktual, tekanan angin, ampere mixer, dan status level langsung dari Sensor Loadcell &amp; Kontroler via kabel USB Serial secara realtime. Seluruh 27 output relai bekerja penuh mengikuti pembacaan sensor nyata.
                    </p>
                  )}
                </div>
              </div>

              {/* MODE INTEGRASI TICKETING (KHUSUS ADMIN) */}
              {(() => {
                const roleStr = (currentUser?.jabatan || "Operator").toUpperCase();
                const canChangeTicketingMode =
                  !onBackToHmi ||
                  roleStr.includes("ADMIN") ||
                  roleStr.includes("DIREKTUR") ||
                  roleStr.includes("MANAGER") ||
                  roleStr.includes("OWNER");
                return (
                  <div className="bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] p-4 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2 flex-wrap gap-2">
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-sans font-black text-cyan-400 uppercase tracking-wider">
                            MODE INTEGRASI TICKETING
                          </span>
                          {!canChangeTicketingMode && (
                            <span className="text-[8px] font-mono font-black px-1.5 py-0.5 rounded bg-rose-950/70 text-rose-300 border border-rose-500/40 uppercase">
                              DIKUNCI • KHUSUS ADMIN
                            </span>
                          )}
                        </div>
                        <span className="text-[8.5px] font-mono text-slate-500 uppercase">
                          PILIH APAKAH HMI TERHUBUNG DENGAN APLIKASI ADMIN TICKETING ATAU BERJALAN MANDIRI (NON-TIKETING).
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!canChangeTicketingMode}
                          onClick={() => {
                            if (!canChangeTicketingMode) return;
                            setDraftTicketingIntegrationMode('TIKETING');
                            setSystemSettingSavedMsg(null);
                          }}
                          className={`text-[9.5px] font-black px-3 py-1 rounded transition-all select-none font-mono ${
                            !canChangeTicketingMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            draftTicketingIntegrationMode === 'TIKETING'
                              ? 'bg-cyan-500 hover:bg-cyan-400 text-black font-black'
                              : 'bg-[#121c32] hover:bg-slate-800 text-slate-400 border border-slate-800 font-bold'
                          }`}
                        >
                          TIKETING (TERHUBUNG)
                        </button>
                        <button
                          type="button"
                          disabled={!canChangeTicketingMode}
                          onClick={() => {
                            if (!canChangeTicketingMode) return;
                            setDraftTicketingIntegrationMode('NON_TIKETING');
                            setSystemSettingSavedMsg(null);
                          }}
                          className={`text-[9.5px] font-black px-3 py-1 rounded transition-all select-none font-mono ${
                            !canChangeTicketingMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            draftTicketingIntegrationMode === 'NON_TIKETING'
                              ? 'bg-indigo-500 hover:bg-indigo-400 text-white font-black'
                              : 'bg-[#121c32] hover:bg-slate-800 text-slate-400 border border-slate-800 font-bold'
                          }`}
                        >
                          NON-TIKETING (MANDIRI)
                        </button>
                      </div>
                    </div>

                    <div className="p-3 bg-slate-900/30 border border-slate-850/55 rounded text-[10px] font-mono uppercase space-y-1.5 leading-relaxed">
                      <span className="text-cyan-400 font-bold col-span-full">DESKRIPSI MODE INTEGRASI:</span>
                      {draftTicketingIntegrationMode === 'TIKETING' ? (
                        <p className="text-slate-400 normal-case leading-normal mt-1">
                          HMI terhubung ke <strong className="text-cyan-300">Aplikasi Admin Ticketing</strong> melalui jaringan LAN lokal: menerima daftar <strong>Buka Jalur Aktif</strong>, perintah loading/antrian, serta mengirim balik status proses dan hasil timbang secara otomatis.
                        </p>
                      ) : (
                        <p className="text-slate-400 normal-case leading-normal mt-1">
                          HMI berjalan <strong className="text-indigo-300">100% Mandiri (Non-Tiketing)</strong>: operator bebas memilih semua resep JMF dan mengisi <strong>Nama Pelanggan &amp; Lokasi Proyek</strong> secara bebas atau dari daftar pelanggan lokal HMI tanpa perlu Buka Jalur Ticketing. Seluruh perintah masuk dan sinkronisasi status Ticketing dinonaktifkan.
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* PENGATURAN JUMLAH SILO BATCHING PLANT */}
              <div id="setting-jumlah-silo" className="bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2 flex-wrap gap-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-sans font-black text-[#00ffd0] uppercase tracking-wider">
                      KONFIGURASI JUMLAH SILO SEMEN
                    </span>
                    <span className="text-[8.5px] font-mono text-slate-500 uppercase">
                      TENTUKAN JUMLAH SILO AKTIF PADA BATCHING PLANT (1 S/D 8). SILO AKAN DISELARASKAN POSISINYA SEJAJAR DI TENGAH TIMBANGAN SEMEN (CENTER ALIGN).
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <button 
                      type="button"
                      onClick={() => {
                        setDraftJumlahSilo(Math.max(1, (draftJumlahSilo ?? 6) - 1));
                        setSystemSettingSavedMsg(null);
                      }}
                      className="w-6 h-6 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-sm select-none cursor-pointer"
                    >-</button>
                    
                    <span className="text-[#00ffd0] font-mono font-black text-xs px-2 w-16 text-center border border-slate-800 bg-slate-950 py-1 rounded">
                      {draftJumlahSilo} SILO
                    </span>
                    
                    <button 
                      type="button"
                      onClick={() => {
                        setDraftJumlahSilo(Math.min(8, (draftJumlahSilo ?? 6) + 1));
                        setSystemSettingSavedMsg(null);
                      }}
                      className="w-6 h-6 bg-slate-800 hover:bg-slate-700 rounded flex items-center justify-center font-extrabold text-white text-sm select-none cursor-pointer"
                    >+</button>
                  </div>
                </div>

                <div className="p-3 bg-slate-900/30 border border-slate-850/55 rounded text-[10px] font-mono uppercase space-y-1.5 leading-relaxed">
                  <span className="text-cyan-400 font-bold col-span-full">VISUALISASI AKUMULATIF SILO:</span>
                  <p className="text-slate-400 normal-case leading-normal mt-1">
                    Posisi silo semen akan diatur secara otomatis agar senantiasa simetris dan terpusat di atas timbangan semen. Jumlah pilihan silo pada form pendaftaran batch juga akan menyesuaikan dengan pengaturan ini secara dinamis.
                  </p>
                </div>
              </div>

              {/* Save Bar for System & Hopper Tab */}
              <div className="bg-[#060a12]/95 border border-slate-800 rounded-[5px] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleSaveSystemSettings}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[#00ffd0]/15 hover:bg-[#00ffd0]/25 border border-[#00ffd0]/60 hover:border-[#00ffd0] text-[#00ffd0] font-sans font-black text-[10px] tracking-widest uppercase rounded transition-all cursor-pointer shadow-[0_0_12px_rgba(0,255,208,0.18)]"
                  >
                    <Save size={14} />
                    SIMPAN PENGATURAN SISTEM &amp; HOPPER
                  </button>
                  {isSystemDirty && (
                    <span className="text-[9.5px] font-mono font-bold text-amber-300 bg-amber-950/60 border border-amber-500/40 px-2.5 py-1.5 rounded uppercase">
                      Ada perubahan belum disimpan
                    </span>
                  )}
                </div>
                {systemSettingSavedMsg && (
                  <div className="flex items-center gap-2 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-500/50 px-3 py-2 rounded uppercase">
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    <span>{systemSettingSavedMsg}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 bg-[#0c1220] border-t border-slate-850/50 pt-4 flex justify-between text-[8px] font-mono text-slate-500 uppercase select-none">
              <span>Mencakup 3 Modul Model Dinamis PLC</span>
              <span>SINKRONISASI AKTIF LUAR JARINGAN</span>
            </div>
          </div>
        );

      case "Kapasitas Timbangan":
        return (
          <div className="flex-1 bg-[#0b1329]/85 border border-[#1e293b]/80 rounded-[6px] p-6 flex flex-col justify-between overflow-y-auto scrollbar-thin">
            <div className="space-y-6">
              {/* Header Title */}
              <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3 flex-wrap">
                <div className="flex items-center gap-2.5 text-[#00ffd0]">
                  <Scale size={20} className="animate-pulse" />
                  <h4 className="text-sm font-sans font-black tracking-widest uppercase">
                    KAPASITAS TIMBANGAN &amp; LOGIKA MULTI-TIMBANG
                  </h4>
                </div>
                <div className="px-3 py-1.5 rounded bg-cyan-950/40 border border-cyan-800/60 text-[9.5px] font-mono font-black text-cyan-300 uppercase">
                  {batchingPlantMode === 'SYSTEM_2'
                    ? system2WeighingMethod === 'kumulatif'
                      ? `MODE 2 KUMULATIF — AGGREGATE ${(draftCapacities?.aggregate ?? draftCapacities?.pasir ?? 5000).toLocaleString('id-ID')} KG (1 TIMBANGAN)`
                      : `MODE 2 INDEPENDENT — PASIR ${(draftCapacities?.pasir ?? 5000).toLocaleString('id-ID')} KG → BATU ${(draftCapacities?.batu ?? 5000).toLocaleString('id-ID')} KG`
                    : batchingPlantMode === 'SYSTEM_3'
                      ? 'MODE 3 AKTIF — LOSS-IN-WEIGHT (PASIR 15.000 KG / BATU 20.000 KG)'
                      : 'MODE 1 AKTIF — TIMBANGAN TERPISAH'}
                </div>
              </div>

              <p className="text-[10px] font-mono text-slate-400 uppercase leading-relaxed max-w-3xl">
                Nilai kapasitas timbangan di bawah menjadi referensi langsung logika alur kerja penimbangan otomatis SCADA serta pembagi level visualisasi loadcell. Jika kebutuhan material dalam 1 kali mixing melebihi kapasitas timbangan, sistem otomatis memecah penimbangan &amp; discharge menjadi beberapa tahap sebelum Twin Shaft Mixer melakukan pengadukan.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {batchingPlantMode === 'SYSTEM_2' && system2WeighingMethod === 'kumulatif' ? (
                  /* SYSTEM 2 KUMULATIF: Hanya 1 Kapasitas Timbangan Aggregate (Pasir + Batu gabung) */
                  <div className="md:col-span-2 p-4 bg-[#060a12]/80 border border-cyan-500/45 rounded-[5px] flex flex-col justify-between gap-3 shadow-lg">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                      <span className="text-[10px] font-sans font-black text-[#00ffd0] uppercase flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#00ffd0] animate-pulse"></span>
                        1. KAPASITAS TIMBANGAN AGGREGATE (PASIR + BATU — KUMULATIF)
                      </span>
                      <span className="text-[7.5px] font-mono text-amber-300 font-bold uppercase">SINGLE AGGREGATE SCALE</span>
                    </div>
                    <div className="space-y-2 max-w-md">
                      <label className="text-[8.5px] font-mono text-slate-400 uppercase font-black block">Spesifikasi Kapasitas Maksimal Sekali Timbang Aggregate (kg)</label>
                      <div className="relative">
                        <input
                          type="number"
                          min="1"
                          step="100"
                          value={draftCapacities?.aggregate ?? draftCapacities?.pasir ?? 5000}
                          onChange={(e) => {
                            const val = Math.max(1, parseInt(e.target.value) || 0);
                            setDraftCapacities(prev => ({ ...prev, aggregate: val }));
                            setCapacitySavedMsg(null);
                          }}
                          className="bg-[#05080e] border border-cyan-900/40 hover:border-[#00ffd0]/45 focus:border-[#00ffd0] text-cyan-405 text-xs font-mono font-extrabold p-2 px-3 pr-10 rounded outline-none w-full transition-all"
                        />
                        <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-slate-500 font-extrabold">KG</span>
                      </div>
                    </div>
                    <p className="text-[8px] font-mono text-slate-400 normal-case leading-relaxed">
                      Khusus SYSTEM 2 mode <strong className="text-[#00ffd0]">KUMULATIF</strong>: Pasir (P1 &rarr; P2) dan Batu (B1 &rarr; B2) ditimbang ditumpuk dalam 1 hopper timbangan yang sama hingga batas kapasitas ini lalu di-discharge sekaligus. Jika total Pasir + Batu melebihi kapasitas ini (misal total 3.000 kg &gt; kapasitas 2.000 kg), sistem otomatis mengisi penuh Tahap 1 (2.000 kg) &rarr; dump hingga 0 kg &rarr; lanjut menimbang sisa Tahap 2 (1.000 kg) &rarr; dump.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Pasir */}
                    <div className="p-4 bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] flex flex-col justify-between gap-3 shadow-lg">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                        <span className="text-[10px] font-sans font-black text-[#00ffd0] uppercase flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#00ffd0] animate-pulse"></span>
                          1. KAPASITAS TIMBANGAN PASIR
                        </span>
                        <span className="text-[7.5px] font-mono text-slate-500 font-bold uppercase">SAND SCALE</span>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[8.5px] font-mono text-slate-400 uppercase font-black block">Spesifikasi Kapasitas Maksimal (kg)</label>
                        <div className="relative">
                          <input
                            type="number"
                            min="1"
                            step="100"
                            value={draftCapacities?.pasir ?? (batchingPlantMode === 'SYSTEM_3' ? 15000 : 5000)}
                            onChange={(e) => {
                              const val = Math.max(1, parseInt(e.target.value) || 0);
                              setDraftCapacities(prev => ({ ...prev, pasir: val }));
                              setCapacitySavedMsg(null);
                            }}
                            className="bg-[#05080e] border border-cyan-900/40 hover:border-[#00ffd0]/45 focus:border-[#00ffd0] text-cyan-405 text-xs font-mono font-extrabold p-2 px-3 pr-10 rounded outline-none w-full transition-all"
                          />
                          <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-slate-500 font-extrabold">KG</span>
                        </div>
                      </div>
                      <p className="text-[8px] font-mono text-slate-500 normal-case leading-relaxed">
                        {batchingPlantMode === 'SYSTEM_3'
                          ? 'Kapasitas total grup bin pasir pada Mode 3 Loss-In-Weight (Default: 15.000 kg).'
                          : 'Referensi batas atas sekali timbang pasir. Contoh: jika 1 mixing butuh 2.700 kg dan kapasitas 2.000 kg, sistem menimbang 2.000 kg lalu discharge, lalu menimbang sisa 700 kg dan discharge sebelum mixing.'}
                      </p>
                    </div>

                    {/* Batu */}
                    <div className="p-4 bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] flex flex-col justify-between gap-3 shadow-lg">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                        <span className="text-[10px] font-sans font-black text-amber-450 uppercase flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                          2. KAPASITAS TIMBANGAN BATU
                        </span>
                        <span className="text-[7.5px] font-mono text-slate-500 font-bold uppercase">STONE SCALE</span>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[8.5px] font-mono text-slate-404 uppercase font-black block">Spesifikasi Kapasitas Maksimal (kg)</label>
                        <div className="relative">
                          <input
                            type="number"
                            min="1"
                            step="100"
                            value={draftCapacities?.batu ?? (batchingPlantMode === 'SYSTEM_3' ? 20000 : 5000)}
                            onChange={(e) => {
                              const val = Math.max(1, parseInt(e.target.value) || 0);
                              setDraftCapacities(prev => ({ ...prev, batu: val }));
                              setCapacitySavedMsg(null);
                            }}
                            className="bg-[#05080e] border border-cyan-900/40 hover:border-[#00ffd0]/45 focus:border-[#00ffd0] text-cyan-405 text-xs font-mono font-extrabold p-2 px-3 pr-10 rounded outline-none w-full transition-all"
                          />
                          <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-slate-500 font-extrabold">KG</span>
                        </div>
                      </div>
                      <p className="text-[8px] font-mono text-slate-500 normal-case leading-relaxed">
                        {batchingPlantMode === 'SYSTEM_3'
                          ? 'Kapasitas total grup bin batu pada Mode 3 Loss-In-Weight (Default: 20.000 kg).'
                          : (batchingPlantMode === 'SYSTEM_2'
                              ? 'Referensi batas atas sekali timbang batu/split khusus pada SYSTEM 2 setelah seluruh Pasir selesai ditimbang & di-discharge hingga kosong. Otomatis multi-timbang jika target Batu melebihi kapasitas ini (tidak tertukar dengan kapasitas Pasir).'
                              : 'Referensi batas atas sekali timbang batu/split. Otomatis multi-timbang jika target melebihi kapasitas ini.')}
                      </p>
                    </div>
                  </>
                )}

                {/* Semen */}
                <div className="p-4 bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] flex flex-col justify-between gap-3 shadow-lg">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <span className="text-[10px] font-sans font-black text-slate-300 uppercase flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse"></span>
                      3. KAPASITAS TIMBANGAN SEMEN
                    </span>
                    <span className="text-[7.5px] font-mono text-slate-500 font-bold uppercase">CEMENT SCALE</span>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8.5px] font-mono text-slate-404 uppercase font-black block">Spesifikasi Kapasitas Maksimal (kg)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min="1"
                        step="100"
                        value={draftCapacities?.semen ?? 2000}
                        onChange={(e) => {
                          const val = Math.max(1, parseInt(e.target.value) || 0);
                          setDraftCapacities(prev => ({ ...prev, semen: val }));
                          setCapacitySavedMsg(null);
                        }}
                        className="bg-[#05080e] border border-cyan-900/40 hover:border-[#00ffd0]/45 focus:border-[#00ffd0] text-cyan-405 text-xs font-mono font-extrabold p-2 px-3 pr-10 rounded outline-none w-full transition-all"
                      />
                      <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-slate-500 font-extrabold">KG</span>
                    </div>
                  </div>
                  <p className="text-[8px] font-mono text-slate-500 normal-case leading-relaxed">
                    Kapasitas maksimum tabung timbangan semen sekali timbang (Default: 2.000 kg). Sistem juga mendukung multi-timbang jika target semen melebihi kapasitas ini.
                  </p>
                </div>

                {/* Air */}
                <div className="p-4 bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] flex flex-col justify-between gap-3 shadow-lg">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <span className="text-[10px] font-sans font-black text-emerald-450 uppercase flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      4. KAPASITAS TIMBANGAN AIR (WATER)
                    </span>
                    <span className="text-[7.5px] font-mono text-slate-500 font-bold uppercase">WATER SCALE</span>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8.5px] font-mono text-slate-404 uppercase font-black block">Spesifikasi Kapasitas Maksimal (kg)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min="1"
                        step="10"
                        value={draftCapacities?.air ?? 1000}
                        onChange={(e) => {
                          const val = Math.max(1, parseInt(e.target.value) || 0);
                          setDraftCapacities(prev => ({ ...prev, air: val }));
                          setCapacitySavedMsg(null);
                        }}
                        className="bg-[#05080e] border border-cyan-900/40 hover:border-[#00ffd0]/45 focus:border-[#00ffd0] text-cyan-405 text-xs font-mono font-extrabold p-2 px-3 pr-10 rounded outline-none w-full transition-all"
                      />
                      <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-slate-500 font-extrabold">KG</span>
                    </div>
                  </div>
                  <p className="text-[8px] font-mono text-slate-500 normal-case leading-relaxed">
                    Kapasitas maksimum tabung timbangan air sekali timbang (Default: 1.000 kg). Sistem juga mendukung multi-timbang jika target air melebihi kapasitas ini.
                  </p>
                </div>

                {/* Kapasitas Geometris Mixer */}
                <div className="p-4 bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] flex flex-col justify-between gap-3 shadow-lg">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <span className="text-[10px] font-sans font-black text-cyan-400 uppercase flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse"></span>
                      5. KAPASITAS GEOMETRIS MIXER
                    </span>
                    <span className="text-[7.5px] font-mono text-slate-500 font-bold uppercase">GEOMETRIC MIXER CAPACITY</span>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8.5px] font-mono text-slate-404 uppercase font-black block">Spesifikasi Kapasitas (m³)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0.1"
                        max="10.0"
                        step="0.1"
                        value={draftCapacities?.mixerGeometris || 4.0}
                        onChange={(e) => {
                          const val = Math.max(0.1, parseFloat(e.target.value) || 0);
                          setDraftCapacities(prev => ({ ...prev, mixerGeometris: val }));
                          setCapacitySavedMsg(null);
                        }}
                        className="bg-[#05080e] border border-cyan-900/40 hover:border-[#00ffd0]/45 focus:border-[#00ffd0] text-[#00ffd0] text-xs font-mono font-extrabold p-2 px-3 pr-10 rounded outline-none w-full transition-all"
                      />
                      <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-slate-500 font-extrabold">M³</span>
                    </div>
                  </div>
                  <p className="text-[8px] font-mono text-slate-500 normal-case leading-relaxed">
                    Volume kontainer fisik/geometric keseluruhan untuk ruang internal Twin Shaft Mixer (Default: 4.0 m³).
                  </p>
                </div>

                {/* Kapasitas Maksimum Mixing */}
                <div className="p-4 bg-[#060a12]/80 border border-slate-800/80 rounded-[5px] flex flex-col justify-between gap-3 shadow-lg">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <span className="text-[10px] font-sans font-black text-indigo-400 uppercase flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse"></span>
                      6. KAPASITAS MAKSIMUM MIXING
                    </span>
                    <span className="text-[7.5px] font-mono text-slate-500 font-bold uppercase">MAX MIXING CAPACITY</span>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[8.5px] font-mono text-slate-404 uppercase font-black block">Spesifikasi Kapasitas (m³)</label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0.1"
                        max="10.0"
                        step="0.1"
                        value={draftCapacities?.mixerMaxMixing || 3.5}
                        onChange={(e) => {
                          const val = Math.max(0.1, parseFloat(e.target.value) || 0);
                          setDraftCapacities(prev => ({ ...prev, mixerMaxMixing: val }));
                          setCapacitySavedMsg(null);
                        }}
                        className="bg-[#05080e] border border-cyan-900/40 hover:border-[#00ffd0]/45 focus:border-[#00ffd0] text-[#00ffd0] text-xs font-mono font-extrabold p-2 px-3 pr-10 rounded outline-none w-full transition-all"
                      />
                      <span className="absolute right-3 top-2.5 text-[8.5px] font-mono text-slate-500 font-extrabold">M³</span>
                    </div>
                  </div>
                  <p className="text-[8px] font-mono text-slate-500 normal-case leading-relaxed">
                    Kapasitas maksimum beton basah aman per 1x pengadukan Twin Shaft Mixer (Default: 3.5 m³). Digunakan untuk menghitung otomatis jumlah mixing pada form Konfigurasi Batch.
                  </p>
                </div>
              </div>

              {/* Save Bar for Kapasitas Timbangan */}
              <div className="bg-[#060a12]/95 border border-slate-800 rounded-[5px] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleSaveCapacities}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[#00ffd0]/15 hover:bg-[#00ffd0]/25 border border-[#00ffd0]/60 hover:border-[#00ffd0] text-[#00ffd0] font-sans font-black text-[10px] tracking-widest uppercase rounded transition-all cursor-pointer shadow-[0_0_12px_rgba(0,255,208,0.18)]"
                  >
                    <Save size={14} />
                    SIMPAN KAPASITAS TIMBANGAN
                  </button>
                  {isCapacityDirty && (
                    <span className="text-[9.5px] font-mono font-bold text-amber-300 bg-amber-950/60 border border-amber-500/40 px-2.5 py-1.5 rounded uppercase">
                      Ada perubahan belum disimpan
                    </span>
                  )}
                </div>
                {capacitySavedMsg && (
                  <div className="flex items-center gap-2 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-500/50 px-3 py-2 rounded uppercase">
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    <span>{capacitySavedMsg}</span>
                  </div>
                )}
              </div>

              {/* Informational Guidelines Banner */}
              <div className="bg-[#050912]/80 border border-slate-900 rounded-[5px] p-4 text-[10px] font-mono uppercase space-y-2.5 leading-relaxed shadow-md">
                <span className="text-[#00ffd0] font-bold block">ALUR KERJA MULTI-TIMBANG &amp; REKAYASA SCADA:</span>
                <p className="text-slate-400 normal-case leading-relaxed">
                  1. <strong className="text-slate-200">Multi-Stage Weighing Otomatis:</strong> Jika target material per 1x mixing melebihi kapasitas timbangan (misal target Pasir 2.700 kg &gt; kapasitas 2.000 kg), sistem otomatis menimbang tahap 1 (2.000 kg) lalu discharge hingga timbangan kosong, kemudian menimbang sisa kekurangan tahap 2 (700 kg) lalu discharge sebelum proses mixing dimulai. Total aktual (2.000 + 700 = 2.700 kg) diakumulasi otomatis ke laporan produksi &amp; tiket cetak.
                </p>
                <p className="text-slate-400 normal-case leading-relaxed">
                  2. <strong className="text-slate-200">Skala Visualisasi Loadcell:</strong> Semua grafik tinggi material di hopper dihitung proporsional terhadap kapasitas maksimal di atas:
                </p>
                <div className="p-2.5 bg-slate-950 rounded text-center text-[#00ffd0] text-xs font-bold border border-slate-800 font-mono tracking-wider">
                  TINGGI FILLING LEVEL ANIMASI (%) = (BERAT AKTUAL / KAPASITAS TIMBANGAN) x 100%
                </div>
              </div>
            </div>

            <div className="mt-6 bg-[#0c1220] border-t border-slate-850/50 pt-4 flex justify-between text-[8px] font-mono text-slate-500 uppercase select-none">
              <span>Referensi Logika Multi-Timbang Aktif</span>
              <span>SINKRONISASI AKTIF LUAR JARINGAN</span>
            </div>
          </div>
        );

      case "Database Produksi":
        return (
          <DatabaseProduksi logs={logs} />
        );

      case "Brankas Data & Backup":
        return (
          <div className="flex-1 bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-5 overflow-y-auto scrollbar-thin">
            <DataVaultBackupPanel
              appType="HMI"
              branchName={plantNameState}
              plantCode={bpCodeInput}
            />
          </div>
        );

      case "Laporan Harian": {
        let resolvedSiloWeights = siloWeights;
        if (!Array.isArray(resolvedSiloWeights)) {
          try {
            const saved = localStorage.getItem("silo_weights");
            resolvedSiloWeights = saved ? JSON.parse(saved) : [];
          } catch {
            resolvedSiloWeights = [];
          }
        }
        return (
          <LaporanHarian
            logs={logs}
            companyName={companyName}
            companyTagline={companyTagline}
            companyLogo={companyLogo}
            branchName={plantNameState}
            batchingPlantCode={batchingPlantCode || "PKU-BP#1"}
            batchingPlantName={batchingPlantName}
            siloWeights={resolvedSiloWeights || []}
            jumlahSilo={jumlahSilo || 4}
          />
        );
      }

      case "Mirroring Cabang":
        return (
          <LiveMirroringWall
            localLivePayload={localLiveMirrorPayload}
            logs={logs}
            branchName={plantNameState}
            batchingPlantCode={batchingPlantCode || "PKU-BP#1"}
            batchingPlantName={batchingPlantName}
            companyName={companyName}
          />
        );

      case "Print Tiket":
        return (
          <PrintTiket
            logs={logs}
            companyName={companyName}
            companyTagline={companyTagline}
            companyLogo={companyLogo}
            batchingPlantCode={batchingPlantCode}
          />
        );

      case "Kalibrasi Slump":
        return (
          <SlumpCalibration />
        );

      case "Pengaturan Perusahaan":
        return (
          <div className="flex-1 bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-6 flex flex-col justify-between overflow-y-auto scrollbar-thin">
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 text-[#00e5ff]">
                <Settings size={20} className="animate-spin" />
                <h4 className="text-sm font-sans font-black tracking-widest uppercase">
                  PENGATURAN LOGO DAN PROFIL PERUSAHAAN (BUKTI TIMBANG)
                </h4>
              </div>
              <p className="text-[10px] font-mono text-slate-400 uppercase leading-relaxed">
                Konfigurasikan informasi identitas perusahaan yang dicetak pada Bukti Timbang (Tiket Cetak) otomatis SCADA.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                
                {/* Bagian Kiri: Input Form Nama & Penegasan */}
                <div className="space-y-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[9px] font-sans font-black text-slate-400 uppercase">Nama Perusahaan</label>
                    <input
                      type="text"
                      value={draftCompanyName}
                      onChange={(e) => {
                        setDraftCompanyName(e.target.value);
                        setCompanySavedMsg(null);
                      }}
                      className="bg-[#05080e] border border-slate-800 focus:border-[#00ffd0] hover:border-slate-700 text-slate-200 p-2.5 rounded-[4px] text-xs font-mono font-bold uppercase transition-all outline-none"
                      placeholder="CONTOH: PT FARIKA RIAU PERKASA"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[9px] font-sans font-black text-slate-400 uppercase">Penegasan / Slogan Perusahaan</label>
                    <input
                      type="text"
                      value={draftCompanyTagline}
                      onChange={(e) => {
                        setDraftCompanyTagline(e.target.value);
                        setCompanySavedMsg(null);
                      }}
                      className="bg-[#05080e] border border-slate-800 focus:border-[#00ffd0] hover:border-slate-700 text-slate-200 p-2.5 rounded-[4px] text-xs font-mono font-bold uppercase transition-all outline-none"
                      placeholder="CONTOH: ONE STOP CONCRETE SOLUTION"
                    />
                  </div>

                  <div className="bg-[#1e1e10]/30 border-2 border-cyan-500/30 rounded-[4px] p-3 flex items-start gap-2.5">
                    <AlertOctagon size={16} className="text-cyan-500 shrink-0 mt-0.5" />
                    <div className="flex flex-col text-left">
                      <span className="text-[9.5px] font-sans font-black text-cyan-400 uppercase">SINKRONISASI AKTIF</span>
                      <span className="text-[8.5px] font-mono text-slate-400 uppercase mt-1 leading-relaxed">
                        Tekan tombol Simpan untuk menyimpan profil &amp; logo perusahaan secara permanen serta memperbarui header utama dan format cetak Bukti Timbang.
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bagian Kanan: Upload Logo */}
                <div className="bg-[#070b13] border border-slate-800 p-4 rounded-[4px] flex flex-col gap-4">
                  <span className="text-[9px] font-sans font-black text-slate-400 uppercase block border-b border-slate-900 pb-1">
                    LOGO PERUSAHAAN (BUKTI TIMBANG)
                  </span>

                  <div className="flex items-center gap-4">
                    {/* Preview Logo */}
                    <div className="w-20 h-20 bg-white rounded-full border-2 border-slate-800 flex items-center justify-center p-1 shadow-md relative group shrink-0 overflow-hidden">
                      {draftCompanyLogo ? (
                        <img 
                          src={draftCompanyLogo} 
                          alt="Company Logo Preview" 
                          className="w-full h-full rounded-full object-cover bg-white"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="text-center flex flex-col items-center justify-center select-none">
                          <span className="text-blue-800 text-[6px] font-black leading-none uppercase tracking-tighter">
                            DEFAULT<br/>FARIKA
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 flex flex-col gap-2">
                      <span className="text-[8.5px] font-mono text-slate-505 normal-case leading-relaxed">
                        Unggah logo baru untuk mengganti logo default pada tiket bukti timbang. Format JPEG/PNG direkomendasikan dengan rasio 1:1 (circular).
                      </span>
                      
                      <div className="flex items-center gap-2">
                        <label className="bg-cyan-600 hover:bg-cyan-500 text-black text-[9px] font-sans font-black uppercase px-3 py-2 rounded transition-all cursor-pointer inline-block shadow-md">
                          Pilih File Logo
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                const reader = new FileReader();
                                reader.onload = (event) => {
                                  const result = event.target?.result as string;
                                  setDraftCompanyLogo(result);
                                  setCompanySavedMsg(null);
                                };
                                reader.readAsDataURL(file);
                              }
                            }}
                          />
                        </label>

                        {draftCompanyLogo && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftCompanyLogo("");
                              setCompanySavedMsg(null);
                            }}
                            className="bg-red-950/40 hover:bg-red-900 border border-red-900/60 text-red-400 hover:text-white text-[9px] font-sans font-black uppercase px-3 py-2 rounded transition-all cursor-pointer"
                          >
                            Hapus Logo
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Logo Display Example in Print Layout */}
                  <div className="p-3 bg-slate-950 rounded border border-slate-900">
                    <span className="text-[8px] font-mono text-slate-500 uppercase tracking-widest block mb-1.5">Simulasi Print-Out Header:</span>
                    <div className="flex items-center gap-3 bg-white p-3 rounded text-slate-900 border border-slate-300">
                      <div className="w-10 h-10 rounded-full border-2 border-blue-800 flex items-center justify-center p-0.5 overflow-hidden">
                        {draftCompanyLogo ? (
                          <img src={draftCompanyLogo} alt="Logo" className="w-full h-full rounded-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <span className="text-blue-800 text-[6px] font-bold leading-none tracking-tighter">FARIKA</span>
                        )}
                      </div>
                      <div className="text-left">
                        <div className="text-[10px] font-black text-blue-900 uppercase leading-none">{draftCompanyName || 'PT FARIKA RIAU PERKASA'}</div>
                        <div className="text-[7.5px] font-bold text-slate-700 uppercase mt-1 leading-none">{draftCompanyTagline || 'ONE STOP CONCRETE SOLUTION'}</div>
                      </div>
                    </div>
                  </div>

                </div>

              </div>

              {/* Save Action Bar for Pengaturan Perusahaan */}
              <div className="bg-[#060a12]/95 border border-slate-800 rounded-[5px] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleSaveCompanyProfile}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[#00ffd0]/15 hover:bg-[#00ffd0]/25 border border-[#00ffd0]/60 hover:border-[#00ffd0] text-[#00ffd0] font-sans font-black text-[10px] tracking-widest uppercase rounded transition-all cursor-pointer shadow-[0_0_12px_rgba(0,255,208,0.18)]"
                  >
                    <Save size={14} />
                    SIMPAN PROFIL &amp; LOGO PERUSAHAAN
                  </button>
                  {isCompanyDirty && (
                    <span className="text-[9.5px] font-mono font-bold text-amber-300 bg-amber-950/60 border border-amber-500/40 px-2.5 py-1.5 rounded uppercase">
                      Ada perubahan belum disimpan
                    </span>
                  )}
                </div>
                {companySavedMsg && (
                  <div className="flex items-center gap-2 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-500/50 px-3 py-2 rounded uppercase">
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    <span>{companySavedMsg}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 bg-[#0c1220] border-t border-slate-850/50 pt-4 flex justify-between text-[8px] font-mono text-slate-500 uppercase select-none shrink-0">
              <span>Mencakup Pengaturan Profil & Visual Logo</span>
              <span>SINKRONISASI AMAN SECARA LOKAL</span>
            </div>
          </div>
        );

      case "Pengaturan Plant":
        return (
          <div className="flex-1 bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-6 flex flex-col justify-between overflow-y-auto scrollbar-thin">
            <div className="space-y-6">
              {/* Header Title */}
              <div className="flex items-center gap-2.5 text-[#00ffd0]">
                <Globe size={20} className="animate-pulse" />
                <h4 className="text-sm font-sans font-black tracking-widest uppercase">
                  PENGATURAN PLANT IDENTITY & CLOUD MONITORING
                </h4>
              </div>
              <p className="text-[10px] font-mono text-slate-400 uppercase leading-relaxed max-w-4xl">
                Tentukan identitas unik untuk komputer HMI ini (tidak menggunakan nama device Windows bawaan). Data produksi, sisa stok harian, alarm, serta aktivitas operator akan dibungkus dengan ID unik ini sebelum diantrekan secara offline untuk disinkronkan ke cloud secara aman.
              </p>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
                {/* Kolom Kiri: Form Identitas */}
                <div className="bg-[#05080e]/90 border border-slate-800 rounded p-5 space-y-4 shadow-lg">
                  <span className="text-[10px] font-sans font-black text-[#00ffd0] tracking-wider uppercase border-b border-slate-800 pb-2 block">
                    1. IDENTITAS LOKAL BATCHING PLANT
                  </span>

                  <div className="space-y-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[9px] font-sans font-black text-slate-400 uppercase">Perusahaan Induk</label>
                      <input
                        type="text"
                        value={plantCompanyState}
                        onChange={(e) => setPlantCompanyState(e.target.value)}
                        className="bg-[#0b1220] border border-slate-800 focus:border-[#00ffd0] hover:border-slate-700 text-slate-200 p-2.5 rounded-[4px] text-xs font-mono font-bold uppercase transition-all outline-none"
                        placeholder="Contoh: PT Farika Riau Perkasa"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[9px] font-sans font-black text-amber-500 uppercase">KODE / ID PLANT (UNIK)</label>
                        <input
                          type="text"
                          value={plantIdState}
                          onChange={(e) => setPlantIdState(e.target.value)}
                          className="bg-[#0b1220] border border-slate-800 focus:border-[#00ffd0] hover:border-slate-700 text-amber-400 p-2.5 rounded-[4px] text-xs font-mono font-black uppercase transition-all outline-none"
                          placeholder="Contoh: PKU01"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[9px] font-sans font-black text-[#00ffd0] uppercase">NAMA CABANG / PLANT</label>
                        <input
                          type="text"
                          value={plantNameState}
                          onChange={(e) => setPlantNameState(e.target.value)}
                          className="bg-[#0b1220] border border-slate-800 focus:border-[#00ffd0] hover:border-slate-700 text-[#00ffd0] p-2.5 rounded-[4px] text-xs font-mono font-extrabold uppercase transition-all outline-none"
                          placeholder="Contoh: Pekanbaru"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[9px] font-sans font-black text-slate-400 uppercase">Alamat Plant (Opsional)</label>
                      <textarea
                        value={plantAddressState}
                        onChange={(e) => setPlantAddressState(e.target.value)}
                        className="bg-[#0b1220] border border-slate-800 focus:border-[#00ffd0] hover:border-slate-700 text-slate-200 p-2.5 rounded-[4px] text-xs font-mono font-bold uppercase transition-all outline-none h-20 resize-none"
                        placeholder="Contoh: Jl. Raya Pekanbaru - Dumai KM 12"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        savePlantIdentity({
                          plantCompany: plantCompanyState,
                          plantId: plantIdState,
                          plantName: plantNameState,
                          plantAddress: plantAddressState,
                          registeredAt: new Date().toISOString()
                        });
                        
                        localStorage.setItem('plant_id', plantIdState);
                        localStorage.setItem('plant_name', plantNameState);
                        localStorage.setItem('plant_company', plantCompanyState);
                        localStorage.setItem('plant_address', plantAddressState);
                        localStorage.setItem('plant_registered', 'true');
                        window.dispatchEvent(new Event("plant_identity_updated"));
                        
                        const msg = `Identitas plant "${plantIdState} - ${plantNameState}" berhasil disimpan!`;
                        setPlantIdentitySavedMsg(msg);
                        setTimeout(() => {
                          setPlantIdentitySavedMsg((curr) => (curr === msg ? null : curr));
                        }, 4000);
                      }}
                      className="w-full flex items-center justify-center gap-2 bg-[#00ffd0]/10 hover:bg-[#00ffd0]/20 border border-[#00ffd0]/30 hover:border-[#00ffd0] text-[#00ffd0] font-sans font-black text-[10px] tracking-widest uppercase py-3 rounded transition-all cursor-pointer shadow-[0_0_8px_rgba(0,255,208,0.1)] hover:shadow-[0_0_15px_rgba(0,255,208,0.3)]"
                    >
                      <Save size={14} />
                      SIMPAN PERUBAHAN IDENTITAS PLANT
                    </button>

                    {plantIdentitySavedMsg && (
                      <div className="flex items-center gap-2 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-500/50 px-3 py-2 rounded uppercase">
                        <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                        <span>{plantIdentitySavedMsg}</span>
                      </div>
                    )}
                    
                    <p className="text-[8px] font-mono text-slate-500 uppercase leading-relaxed text-center mt-1">
                      ⚠️ Mengubah ID plant akan mengelompokkan data cloud monitoring berikutnya ke ID cabang yang baru.
                    </p>
                  </div>
                </div>

                {/* Kolom Kanan: Real Firebase Firestore Cloud Sync & Monitoring Android */}
                <CloudSyncPanel
                  logs={logs}
                  branchName={plantNameState}
                  bpCodeFull={bpCodeInput}
                  bpFullName={bpNameInput}
                />
              </div>
            </div>

            <div className="mt-6 bg-[#0c1220] border-t border-slate-850/50 pt-4 flex justify-between text-[8px] font-mono text-slate-500 uppercase select-none shrink-0">
              <span>SINKRONISASI ASINKRON: PEMBUNGKUS MULTI-PLANT AUTOMATIC INTEGRATED CONCRETE</span>
              <span>VERSI SISTEM: SCADA v2.4a-CLOUD</span>
            </div>
          </div>
        );

      default:
        return (
          <div className="flex-1 bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-6 flex flex-col items-center justify-center text-center overflow-hidden">
            <Wrench size={36} className="text-cyan-400 opacity-60 animate-bounce" />
            <span className="text-[12px] font-sans font-black text-[#00e5ff] tracking-widest uppercase mt-4">
              KONTROL PANEL [{activeMenu.toUpperCase()}]
            </span>
            <span className="text-[10px] font-mono text-slate-400 uppercase mt-2 max-w-sm leading-relaxed">
              Modul setelan admin ini sedang berada dalam masa sinkronisasi atau penyesuaian hardware pembacaan PLC internal.
            </span>
          </div>
        );
    }
  };

  const uRole = (currentUser?.jabatan || "Operator").toUpperCase();

  return (
    <div className="fixed inset-0 z-[250] bg-[#070b13] p-3 flex flex-col h-screen select-none font-sans overflow-hidden">
      
      {/* Top Header Panel */}
      <div className="h-[48px] bg-[#0c1220] border border-slate-800/80 rounded-[6px] flex items-center justify-between px-4 mb-3 shadow-md shrink-0">
        <div className="flex items-center gap-3">
          <Layout size={18} className="text-[#00e5ff] drop-shadow-[0_0_5px_rgba(0,229,255,0.4)]" />
          <span className="text-[12px] font-sans font-black tracking-widest text-white uppercase flex items-center gap-2">
            {uRole === "DIREKTUR" ? `${batchingPlantName} - EXECUTIVE DASHBOARD` :
             uRole === "SUPERVISOR" ? `${batchingPlantName} - SUPERVISOR DASHBOARD` :
             uRole === "LOGISTIK" ? `${batchingPlantName} - LOGISTICS DASHBOARD` :
             uRole === "OPERATOR" ? `${batchingPlantName} - SETTING OPERATOR` :
             `${batchingPlantName} - ADMINISTRATION DASHBOARD`}
            <span className="text-[7.5px] font-mono font-bold text-cyan-400 bg-cyan-900/45 border border-cyan-800/50 px-1.5 py-0.5 rounded-[3.5px] uppercase select-none tracking-normal">
              {uRole === "OPERATOR" ? "AKSES TERBATAS" : `${uRole} MODE`}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onBackToHmi && (
            <button
              type="button"
              onClick={onBackToHmi}
              className="px-2.5 py-1 rounded-[4px] bg-cyan-950/80 hover:bg-cyan-900/90 border border-cyan-500/40 text-[#00e5ff] font-sans font-bold text-[10px] uppercase flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title="Kembali ke Halaman Utama Produksi HMI"
            >
              <ArrowLeft size={12} className="text-[#00e5ff]" />
              <span>Kembali ke HMI</span>
            </button>
          )}
          {uRole !== "OPERATOR" && (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("open_license_manager"))}
              className="px-2.5 py-1 rounded-[4px] bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-500/40 text-emerald-200 font-sans font-bold text-[10px] uppercase flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title="Lihat Machine ID, Masa Aktif, atau Perpanjang Lisensi Aplikasi"
            >
              <KeyRound size={12} className="text-[#00ffd0]" />
              <span>Lisensi HMI</span>
            </button>
          )}
          {/* Current visual active menu breadcrumb */}
          <div className="flex items-center gap-1.5 font-mono text-[9px] text-slate-400 uppercase font-black bg-slate-900/60 px-2 py-1 rounded-[4px] border border-slate-850">
            <Compass size={10} className="text-cyan-400" />
            <span>SYS</span>
            <span className="text-slate-600 font-bold">&gt;</span>
            <span className="text-[#00ffd0]">{activeMenu}</span>
          </div>
        </div>
      </div>

      {/* Main Dual-Layout View */}
      <div className="flex-1 flex gap-3 min-h-0 overflow-hidden">
        {/* Left Side menu Bar */}
        <Sidebar
          activeMenu={activeMenu}
          setActiveMenu={setActiveMenu}
          onLogout={onLogout}
          onBackToHmi={onBackToHmi}
          userRole={currentUser?.jabatan}
        />

        {/* Right Dynamic Contents Panel Container */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {renderContent()}
        </div>
      </div>
    </div>
  );
};
