import { describe, expect, it } from 'vitest'
import {
  detectColumnMapping,
  detectHeaderAndMapping,
  detectHeaderRow,
} from '../../src/domain/parsing'

describe('header and field detection', () => {
  it('finds a header after preamble rows and maps synonyms in independent order', () => {
    const rows = [
      ['某虚构项目工程量清单'],
      [],
      ['编制说明', '以下数据仅供测试'],
      [
        '金额',
        '清单项目名称',
        '计量单位',
        '清单项目编码',
        '清单工程量',
        '工作内容',
        '含税综合单价',
      ],
      [100, '项目一', 'm2', '001', 10, '特征', 10],
    ]
    const detection = detectHeaderRow(rows)
    expect(detection).not.toBeNull()
    expect(detection?.headerRow).toBe(4)
    expect(detection?.rowIndex).toBe(3)
    expect(detection?.mapping).toEqual({
      headerRow: 4,
      itemCodeColumn: 3,
      itemNameColumn: 1,
      itemDescriptionColumn: 5,
      unitColumn: 2,
      quantityColumn: 4,
      unitPriceColumn: 6,
      totalPriceColumn: 0,
    })
    expect(detectHeaderAndMapping(rows)).toEqual(detection)
  })

  it('recognizes every required synonym family', () => {
    const mapping = detectColumnMapping([
      '项目编号',
      '名称',
      '项目特征描述',
      '单位',
      '数量',
      '单价',
      '综合合价',
    ])
    expect(Object.values(mapping).filter((value) => value !== null)).toHaveLength(8)
  })

  it('does not mistake a single title phrase for a field header', () => {
    expect(detectHeaderRow([['虚构项目工程量清单'], ['说明文字']])).toBeNull()
  })

  it('only scans the first 30 non-empty rows', () => {
    const rows = Array.from({ length: 30 }, (_, index) => [`说明 ${String(index + 1)}`])
    rows.push(['项目编码', '项目名称', '单位', '工程量'])
    expect(detectHeaderRow(rows)).toBeNull()
  })
})
