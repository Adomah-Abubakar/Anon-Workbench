# Synthetic Excel fixture

`workbench.xls` contains only six invented records, not research/patient data. It has a cover sheet, `Research table` (title row 1, headers row 2) and a hidden sheet. Text identifiers start with zeros, and the numeric column includes zero.

It was generated locally from `tests.test_excel_import.sample_xlsx()` and converted using LibreOffice's `MS Excel 97` export filter. No additional Python production/test dependencies are required. The XLSX equivalent is generated in memory in tests; this static legacy BIFF/OLE fixture exercises the real xlrd reader rather than a mock.

To regenerate in a temporary directory, save the bytes returned by `sample_xlsx()` as `workbench.xlsx`, then run `libreoffice --headless --convert-to 'xls:MS Excel 97' --outdir <temporary-output-directory> <temporary-input-directory>/workbench.xlsx`. Compare imported records with the XLSX fixture before replacing the binary.
