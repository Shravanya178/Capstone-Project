# Copyright (c) 2026 Shravanya Andhale, Nikhil Kadam, Sanket Patil, Khushi Shukla,
# Asma Parveen I Siddavatam and Pradnya Karekar
"""
Deterministic Clinical Entity Recognition Rule Baseline.

Extracts breast oncology biomarkers, histological types, grades, tumor dimensions,
lymph node findings, and laterality from clinical narratives with exact text spans.
"""

from typing import List, Dict, Any, Optional
import re
import uuid

from src.nlp.text_preprocessor import ClinicalTextPreprocessor


class ClinicalRuleExtractor:
    """Regex and rule-based extractor for breast pathology reports and imaging impressions."""

    METHOD_NAME = "rule_regex"

    ER_NAME = r"(?:(?i:estrogen\s+receptors?)(?:\s*\(ER\))?|\bER\b)"
    PR_NAME = r"(?:(?i:progesterone\s+receptors?)(?:\s*\((?:PR|PgR)\))?|\bPR\b|\bPgR\b)"
    _OTHER_MARKER = re.compile(r"\bER\b|\bPR\b|\bPgR\b|(?i:estrogen|progesterone|HER-?2|Ki-?67)|[;\n]")

    _DIMENSIONS = r"(?P<a>\d+(?:\.\d+)?)\s*(?:x\.?\s*(?P<b>\d+(?:\.\d+)?))?(?:\s*x\.?\s*(?P<c>\d+(?:\.\d+)?))?\s*(?P<unit>cm|mm)\b"
    # "size: 2.2 cm", "largest dimension of the tumour is 34 mm". A threshold ("over 0.1 cm") is skipped.
    _SIZE_AFTER = (
        r"(?:\b(?:measuring|measures|measured|spanning|dimension|diameter|size)\b(?:\s+(?:is|of))?"
        r"(?:\s+(?:largest\s+focus\s+of\s+)?(?:invasion\s+)?(?:over|greater\s+than|more\s+than|>)\s*[\d.]+\s*(?:cm|mm))?"
        r"|\b(?:largest|greatest|maximum)\s+(?:dimension|diameter)\b(?:(?!\bover\b|\bthan\b)[^.\d>]){0,60}?)\s*:?\s*"
    ) + _DIMENSIONS
    # "a 1.3 x 1.1 x 1.0 cm mass"
    _SIZE_BEFORE = _DIMENSIONS + r"\s*(?:mass|tumou?r|lesion|carcinoma)\b"
    _NODES_NEGATIVE = (
        r"\b(?:no\s+evidence\s+of|negative\s+for)\s+(?:(?:right|left|bilateral)\s+)?(?:axillary\s+)?lymphadenopathy\b"
        r"|\bnegative\s+for\s+(?:axillary\s+)?(?:nodal\s+)?metasta\w+"
        r"|\bnodes?\b[^.;:]{0,40}?\b(?:negative|free\s+of|no\s+metasta\w+)"
    )
    _NODES_POSITIVE = (
        r"\bnodes?\b[^.;]{0,30}?\bwith\s+metastatic\b"
        r"|\bmetasta\w+[^.;]{0,30}?\b(?:present\s+)?in\b[^.;]{0,30}?\bnodes?\b"
        r"|\bnodes?\s+(?:are\s+|is\s+)?(?:positive|involved)\b"
    )
    _INVASIVE = r"\b(?:invasive|infiltrating)\b"

    @classmethod
    def _observation(cls, concept: str, value: Any, raw: str, start: int, end: int, report_id: str,
                     source_dataset: str, unit: Optional[str] = None, confidence: float = 0.95,
                     status: str = "documented") -> Dict[str, Any]:
        return {
            "observation_id": str(uuid.uuid4()),
            "concept": concept,
            "normalized_value": value,
            "raw_value": raw,
            "status": status,
            "unit": unit,
            "timepoint": "pre_treatment",
            "provenance": {
                "source_dataset": source_dataset,
                "source_file": report_id,
                "source_record_id": report_id,
                "source_field_path": f"char_{start}_{end}",
            },
            "extraction": {"method": cls.METHOD_NAME, "confidence": confidence},
        }

    @classmethod
    def _receptor(cls, sentence: str, offset: int, concept: str, name: str, report_id: str,
                  source_dataset: str) -> List[Dict[str, Any]]:
        """Reads the value that follows a receptor mention, stopping at the next marker."""
        out: List[Dict[str, Any]] = []
        for mention in re.finditer(name, sentence):
            tail = sentence[mention.end():mention.end() + 90]
            stop = cls._OTHER_MARKER.search(tail)
            if stop:
                tail = tail[:stop.start()]
            word = re.search(r"^\s*(\+|-(?![\w]))|\b(low[\s-]+positive|positive|negative|equivocal|pos|neg)\b", tail, re.IGNORECASE)
            pct = re.search(r"(?<![\d.<>])(<\s*)?(\d{1,3})\s*%", tail)
            # A value must sit close to the receptor name, or it belongs to something else.
            if not word and not pct:
                continue
            context = ClinicalTextPreprocessor.analyze_context(sentence, mention.group(0))
            token = (word.group(0).strip().lower() if word else "")
            number = None if not pct or pct.group(1) else float(pct.group(2))
            if token in {"negative", "neg", "-"} or context["is_negated"] or (number is not None and number < 1):
                value = "negative"
            elif token == "equivocal":
                value = "equivocal"
            elif concept == "er_status" and ("low" in token or (number is not None and number <= 10)):
                value = "er_low"
            elif number is not None or token in {"positive", "pos", "+"} or "low" in token:
                value = "positive"
            else:
                continue
            end = max(word.end() if word else 0, pct.end() if pct else 0)
            out.append(cls._observation(
                concept, value, sentence[mention.start():mention.end() + end],
                offset + mention.start(), offset + mention.end() + end, report_id, source_dataset,
                "%" if number is not None else None,
                0.95 if number is not None else 0.90,
                "equivocal" if value == "equivocal" else "documented",
            ))
        return out

    @classmethod
    def extract_from_text(cls, text: str, report_id: str, source_dataset: str = "NARRATIVE_TEXT") -> List[Dict[str, Any]]:
        """Processes clinical narrative and extracts canonical clinical observations."""
        sentences = ClinicalTextPreprocessor.split_sentences(text)
        cleaned = ClinicalTextPreprocessor.clean_text(text)
        observations: List[Dict[str, Any]] = []
        ranks: Dict[str, int] = {}

        for sent_info in sentences:
            sent_text = sent_info["text"]
            sent_offset = sent_info["start_char"]

            # 1-2. ER and PR (Blackbook 4.2.4 / 4.2.6)
            observations.extend(cls._receptor(sent_text, sent_offset, "er_status", cls.ER_NAME, report_id, source_dataset))
            observations.extend(cls._receptor(sent_text, sent_offset, "pr_status", cls.PR_NAME, report_id, source_dataset))

            # "positive for estrogen and progesterone receptors (100%)"
            for m in re.finditer(
                r"\b(positive|negative)\s+for\s+(?:both\s+)?((?:estrogen|progr?esterone)(?:\s*(?:and|&|,)\s*(?:estrogen|progr?esterone))?)\s+receptors?(?:\s*\((\d{1,3})\s*%\))?",
                sent_text, re.IGNORECASE,
            ):
                for word, concept in (("estrogen", "er_status"), ("esterone", "pr_status")):
                    if word in m.group(2).lower() and not any(
                        o["concept"] == concept and o["provenance"]["source_field_path"] >= "" and o["raw_value"] in sent_text
                        for o in observations
                    ):
                        observations.append(cls._observation(
                            concept, m.group(1).lower(), m.group(0), sent_offset + m.start(), sent_offset + m.end(),
                            report_id, source_dataset, "%" if m.group(3) else None,
                        ))

            # 3. HER2 Extraction. The IHC score is kept when it follows the word ("Positive, 3+").
            her2_value = r"(0(?![.\d])|1\+|2\+|3\+|positive|negative|pos\b|neg\b|\+(?![A-Za-z0-9])|-(?![A-Za-z0-9])|equivocal|amplified|non-amplified)"
            her2_matches = list(re.finditer(
                r"\bHER-?2(?:\s*/\s*neu)?(?:\s*\(\s*IHC\s*\)|\s+IHC)?(?:\s+status)?\s*(?::|\s+is\s+)?\s*(?:IHC\s*)?(?:Score\s+)?"
                + her2_value + r"(?:\s*[,(]\s*(?:score\s*)?[0-3]\+\s*\)?)?",
                sent_text, re.IGNORECASE,
            ))
            # "negative for Her-2/neu"
            her2_matches += re.finditer(r"\b(positive|negative)\s+for\s+HER-?2(?:\s*/\s*neu)?\b", sent_text, re.IGNORECASE)
            for m in her2_matches:
                match_str = m.group(0)
                raw_val = m.group(1).lower()
                context = ClinicalTextPreprocessor.analyze_context(sent_text, match_str)

                if raw_val in {"3+", "positive", "pos", "+", "amplified"} and not context["is_negated"]:
                    norm_val = "positive"
                    status = "documented"
                elif raw_val in {"0", "1+", "negative", "neg", "-", "non-amplified"} or context["is_negated"]:
                    norm_val = "negative"
                    status = "documented"
                elif raw_val == "2+" or "equivocal" in raw_val or context["is_uncertain"]:
                    norm_val = "equivocal"
                    status = "equivocal"
                else:
                    norm_val = "unknown"
                    status = "unknown"

                observations.append({
                    "observation_id": str(uuid.uuid4()),
                    "concept": "her2_status",
                    "normalized_value": norm_val,
                    "raw_value": match_str,
                    "status": status,
                    "unit": None,
                    "timepoint": "pre_treatment",
                    "provenance": {
                        "source_dataset": source_dataset,
                        "source_file": report_id,
                        "source_record_id": report_id,
                        "source_field_path": f"char_{sent_offset + m.start()}_{sent_offset + m.end()}",
                    },
                    "extraction": {
                        "method": cls.METHOD_NAME,
                        "confidence": 0.95,
                    },
                })

            # 4. Histologic Type
            type_match = re.search(
                r"\b((?:invasive|infiltrating)\s+(?:(?:well|moderately|poorly)[\s-]+differentiated\s+)?(?:ductal|duct|lobular)(?:\s+carcinoma)?|ductal\s+carcinoma\s+in\s+situ|dcis|idc|ilc)\b",
                sent_text,
                re.IGNORECASE,
            )
            if type_match and re.search(r"\b(?:no|without)\b[^.;:]{0,20}$", sent_text[:type_match.start()], re.IGNORECASE):
                type_match = None
            if type_match and re.match(r"[^.;]{0,20}?(?:\bnot\s+(?:identified|present|seen)|\babsent\b|\bnone\b|:\s*no\b)", sent_text[type_match.end():], re.IGNORECASE):
                type_match = None
            if type_match:
                t_str = type_match.group(0).lower()
                if "in situ" in t_str or t_str == "dcis":
                    norm_type = "ductal_carcinoma_in_situ"
                else:
                    norm_type = "invasive_lobular_carcinoma" if "lobular" in t_str or t_str == "ilc" else "invasive_ductal_carcinoma"
                observations.append({
                    "observation_id": str(uuid.uuid4()),
                    "concept": "histologic_diagnosis",
                    "normalized_value": norm_type,
                    "raw_value": type_match.group(0),
                    "status": "documented",
                    "unit": None,
                    "timepoint": "pre_treatment",
                    "provenance": {
                        "source_dataset": source_dataset,
                        "source_file": report_id,
                        "source_record_id": report_id,
                        "source_field_path": f"char_{sent_offset + type_match.start()}_{sent_offset + type_match.end()}",
                    },
                    "extraction": {
                        "method": cls.METHOD_NAME,
                        "confidence": 0.98,
                    },
                })

            # 5. Histologic Grade
            grade_match = re.search(
                r"\b(?:nottingham\s+)?grade\s*([1-3]|i{1,3})\b|\b(poorly|moderately|well)\s+differentiated\b",
                sent_text,
                re.IGNORECASE,
            )
            if grade_match:
                g_str = grade_match.group(0).lower()
                if "iii" in g_str or "3" in g_str or "poorly" in g_str:
                    norm_g = "grade_3"
                elif "ii" in g_str or "2" in g_str or "moderately" in g_str:
                    norm_g = "grade_2"
                elif "i" in g_str or "1" in g_str or "well" in g_str:
                    norm_g = "grade_1"
                else:
                    norm_g = "grade_3"
                observations.append({
                    "observation_id": str(uuid.uuid4()),
                    "concept": "histologic_grade",
                    "normalized_value": norm_g,
                    "raw_value": grade_match.group(0),
                    "status": "documented",
                    "unit": "grade",
                    "timepoint": "pre_treatment",
                    "provenance": {
                        "source_dataset": source_dataset,
                        "source_file": report_id,
                        "source_record_id": report_id,
                        "source_field_path": f"char_{sent_offset + grade_match.start()}_{sent_offset + grade_match.end()}",
                    },
                    "extraction": {
                        "method": cls.METHOD_NAME,
                        "confidence": 0.95,
                    },
                })

            # 6. Tumor Size. A specimen's own dimensions are not the tumour's.
            sizes = list(re.finditer(cls._SIZE_AFTER, sent_text, re.IGNORECASE))
            sizes += [m for m in re.finditer(cls._SIZE_BEFORE, sent_text, re.IGNORECASE) if not any(m.start() < e.end() and e.start() < m.end() for e in sizes)]
            for size in sizes:
                before = cleaned[max(0, sent_offset + size.start() - 90):sent_offset + size.start()].lower()
                tumour_at = max((m.end() for m in re.finditer(r"tumou?r|carcinoma|mass|lesion|nodule", before)), default=-1)
                other_at = max((m.start() for m in re.finditer(r"specimen|ellipse|fragment|\bskin\b|\bnodes?\b|deposit|metasta", before)), default=-1)
                if other_at > tumour_at:
                    continue
                values = [float(g) for g in size.group("a", "b", "c") if g]
                largest = max(values) * (10.0 if size.group("unit").lower() == "cm" else 1.0)
                around = before + size.group(0).lower()
                rank = (4 if re.search(r"tumou?r\s+size|size\s+of\s+(?:the\s+)?(?:largest\s+)?(?:invasive\s+)?(?:tumou?r|carcinoma)|invasive", around)
                        else 3 if re.search(r"tumou?r|carcinoma", around) else 2 if re.search(r"mass|lesion|nodule", around) else 1)
                observations.append(cls._observation(
                    "tumor_largest_diameter_mm", round(largest, 1), size.group(0),
                    sent_offset + size.start(), sent_offset + size.end(), report_id, source_dataset, "mm", 0.92,
                ))
                ranks[observations[-1]["observation_id"]] = rank

            # 7. Lymph node findings: counts ("2/14", "2 of 14 nodes") first, then wording.
            if re.search(r"\bnodes?\b|lymphadenopathy|\bSLNB\b", sent_text, re.IGNORECASE):
                found = None
                count = re.search(
                    r"\b(\d{1,2})\s*(?:/|of|out\s+of)\s*\d{1,2}(?![/\d])(?=[^.;]{0,50}?\bnodes?\b)"
                    r"|\bnodes?\b[^.;]{0,90}?\(\s*(\d{1,2})\s*/\s*\d{1,2}\s*\)"
                    r"|\((\d{1,2})\s*/\s*\d{1,2}\)(?=[^.;]{0,30}?\bnodes?\b)",
                    sent_text, re.IGNORECASE,
                )
                negative = re.search(cls._NODES_NEGATIVE, sent_text, re.IGNORECASE)
                positive = re.search(cls._NODES_POSITIVE, sent_text, re.IGNORECASE)
                if count:
                    n = int(next(g for g in count.groups() if g is not None))
                    found = ("positive" if n else "negative", count)
                elif negative:
                    found = ("negative", negative)
                elif positive:
                    found = ("positive", positive)
                if found:
                    observations.append(cls._observation(
                        "lymph_node_involvement", found[0], found[1].group(0),
                        sent_offset + found[1].start(), sent_offset + found[1].end(), report_id, source_dataset, None, 0.95,
                    ))

            def add(concept: str, value: Any, m: "re.Match", unit: Optional[str] = None, confidence: float = 0.95):
                observations.append(cls._observation(
                    concept, value, m.group(0), sent_offset + m.start(), sent_offset + m.end(),
                    report_id, source_dataset, unit, confidence,
                ))

            # Ki-67 proliferation index
            ki = re.search(r"\bKi[\s-]?67\b[^%\n;<>]{0,60}?(\d{1,3}(?:\.\d+)?)\s*%", sent_text, re.IGNORECASE)
            if ki and float(ki.group(1)) <= 100:
                add("ki67_index", float(ki.group(1)), ki, "%")

            # Surgical margin status
            margin = re.search(
                r"\bmargins?\b[^.\n;]{0,50}?\b(negative|positive|close|clear|uninvolved|involved|free)\b"
                r"|\b(negative|positive|close|clear|uninvolved|involved)\s+(?:surgical\s+|resection\s+)?margins?\b",
                sent_text, re.IGNORECASE,
            )
            if margin:
                word = (margin.group(1) or margin.group(2)).lower()
                add("margin_status", "close" if word == "close" else "positive" if word in {"positive", "involved"} else "negative", margin, confidence=0.90)

            # TNM descriptors, clinical (c) or pathological (p). In "pT2 N1a M0" the prefix carries over.
            t_value = r"(is|0|1mi|1a|1b|1c|1|2|3|4a|4b|4c|4d|4)(?![A-Za-z0-9])"
            n_value = r"(0|1mi|1a|1b|1c|1|2a|2b|2|3a|3b|3c|3)(?![A-Za-z0-9])"
            lead = re.search(r"\b([cp])[TN](?=\d|is)", sent_text)
            for concept, letter, value in (("clinical_t_stage", "T", t_value), ("clinical_n_stage", "N", n_value),
                                           ("clinical_m_stage", "M", r"([01])(?![A-Za-z0-9])")):
                tnm = re.search(r"\b([cp])" + letter + value, sent_text)
                if not tnm and lead:
                    tnm = re.search(r"(?<![A-Za-z0-9])()" + letter + value, sent_text)
                if tnm:
                    prefix = tnm.group(1) or (lead.group(1) if lead else "c")
                    if letter == "M" and not (tnm.group(1) and tnm.group(2) == "1"):
                        prefix = "c"  # there is no pathological M0
                    add(concept, prefix + letter + tnm.group(2).lower(), tnm, confidence=0.98)

            # Heart function, which two safety rules read
            lvef = re.search(r"\b(?:LVEF|(?:left\s+ventricular\s+)?ejection\s+fraction)\b[^\d\n.;]{0,30}?(\d{1,2}(?:\.\d+)?)\s*%", sent_text, re.IGNORECASE)
            if lvef:
                add("lvef_percent", float(lvef.group(1)), lvef, "%")

            # 8. Laterality
            lat_match = re.search(r"\b(right\s+breast|left\s+breast|bilateral\s+breast)\b", sent_text, re.IGNORECASE)
            if lat_match:
                l_str = lat_match.group(0).lower()
                norm_lat = "right" if "right" in l_str else ("left" if "left" in l_str else "bilateral")
                observations.append({
                    "observation_id": str(uuid.uuid4()),
                    "concept": "disease_laterality",
                    "normalized_value": norm_lat,
                    "raw_value": lat_match.group(0),
                    "status": "documented",
                    "unit": None,
                    "timepoint": "pre_treatment",
                    "provenance": {
                        "source_dataset": source_dataset,
                        "source_file": report_id,
                        "source_record_id": report_id,
                        "source_field_path": f"char_{sent_offset + lat_match.start()}_{sent_offset + lat_match.end()}",
                    },
                    "extraction": {
                        "method": cls.METHOD_NAME,
                        "confidence": 0.99,
                    },
                })
                # The side that matters is where the invasive tumour is, not a benign or in-situ biopsy.
                if re.search(cls._INVASIVE + r"|mastectomy", sent_text, re.IGNORECASE):
                    ranks[observations[-1]["observation_id"]] = 2 if re.search(cls._INVASIVE, sent_text, re.IGNORECASE) else 1

        # Callers take the first finding of each kind, so put the most specific one first.
        def priority(o: Dict[str, Any]) -> int:
            if o["concept"] == "histologic_diagnosis":
                return 0 if o["normalized_value"] == "ductal_carcinoma_in_situ" else 1
            if o["concept"] == "lymph_node_involvement":
                return 1 if o["normalized_value"] == "positive" else 0
            return ranks.get(o["observation_id"], 0)

        observations.sort(key=lambda o: -priority(o))
        # DCIS often sits beside an invasive tumour. If the report speaks of one, do not report DCIS alone.
        if re.search(r"\b(?:invasive|infiltrating)\s+(?:[a-z-]+\s+){0,3}carcinoma", text, re.IGNORECASE):
            observations = [o for o in observations if o["normalized_value"] != "ductal_carcinoma_in_situ"]
        return observations
