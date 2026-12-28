import type { ClinicalDocument } from "../services/patientStore";

export const CATEGORIES: ClinicalDocument["category"][] = [
  "Histopathology Report", "Breast Biopsy Report", "Immunohistochemistry (IHC) Report", "HER2 ISH/FISH Report",
  "Mammography Report", "Ultrasound Report", "Breast MRI Report", "PET/CT Report", "Blood Chemistry / CBC", "Discharge Summary",
];
