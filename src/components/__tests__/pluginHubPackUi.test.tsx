// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS } from '../../types/bossHealthIndicators';
import { DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS } from '../../types/consumableCooldowns';
import { createEmptyInventory } from '../../types/inventory';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { DEFAULT_SPEC_REGEN_TIMER_OPTIONS } from '../../types/specRegenTimer';
import { BossHealthBarOverlay } from '../BossHealthBarOverlay';
import { ContextMenuProvider } from '../ContextMenu';
import { InventoryContent } from '../GamePanel/InventoryContent';
import { MinimapOrbs } from '../MinimapOrbs';
import { TooltipOverlay, TooltipProvider } from '../Tooltip';

function wrapProviders(ui: ReactElement) {
  return render(
    <TooltipProvider>
      <ContextMenuProvider>{ui}</ContextMenuProvider>
      <TooltipOverlay />
    </TooltipProvider>,
  );
}

describe('Plugin Hub pack UI rendering', () => {
  it('renders Boss Health Indicators threshold ticks and labels on the boss bar', () => {
    const state = {
      currentTick: 10,
      attackTarget: 'zuk',
      lastAttackTarget: 'zuk',
      npcs: [
        {
          id: 'zuk',
          npcTypeId: 7706,
          archetypeId: 'zuk',
          role: 'boss',
          alive: true,
          position: [10, 10],
          previousPosition: [10, 10],
          facingAngle: 0,
          size: 7,
          hp: 900,
          maxHp: 1200,
          history: new Map(),
        },
      ],
    } as unknown as SimulationState;

    const { container } = wrapProviders(
      <BossHealthBarOverlay
        enabled
        simulationState={state}
        showName
        showValues
        showPercentage
        healthIndicators={DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS}
      />,
    );

    const markers = [...container.querySelectorAll('[data-boss-hp-marker]')].map((el) =>
      el.getAttribute('data-boss-hp-marker'),
    );
    expect(markers).toEqual(['Healers (240)', 'Jad (480)', 'Timer (600)']);
    expect(screen.getByText(/Jad \(480\) 40%/)).toBeInTheDocument();
  });

  it('renders Consumable Cooldowns tick badges over cooling inventory items', () => {
    const inv = createEmptyInventory();
    inv[0] = { id: 13441 }; // Anglerfish (food track)
    inv[1] = { id: 3144 }; // Karambwan (combo_food track)

    const { container } = wrapProviders(
      <InventoryContent
        inventory={inv}
        consumableCooldowns={DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS}
        cooldownTracks={{ food: 3, combo_food: 2, potion: 0 }}
      />,
    );

    const badges = [...container.querySelectorAll('[data-consumable-cooldown]')].map((el) => el.textContent);
    expect(badges).toEqual(['3', '2']);
  });

  it('shows Quick Prayer Preview and Spec Regen Timer details on orb hover tooltips', () => {
    const { container } = wrapProviders(
      <MinimapOrbs
        centerX={100}
        centerY={100}
        radius={73}
        currentHP={99}
        maxHP={99}
        currentPrayer={99}
        runEnergy={100}
        specialAttack={50}
        isRunEnabled
        isSpecialAttackActive={false}
        pendingSpecialAttackToggles={0}
        hasSpecialAttack
        onRunToggle={vi.fn()}
        onSpecialAttackToggle={vi.fn()}
        quickPrayerPreviewEnabled
        quickPrayerSelections={[PrayerType.ProtectMagic, PrayerType.Rigour]}
        specRegenTimer={DEFAULT_SPEC_REGEN_TIMER_OPTIONS}
        specialAttackState={{ energy: 50, regenTickCounter: 20, lightbearerEquipped: true }}
      />,
    );

    const prayerOrb = container.querySelector('[data-orb="prayer"]')?.nextElementSibling as HTMLButtonElement;
    expect(prayerOrb).not.toBeNull();
    fireEvent.mouseEnter(prayerOrb, { clientX: 50, clientY: 50 });
    expect(screen.getByText(/Protect from Magic/)).toBeInTheDocument();
    expect(screen.getByText(/Rigour/)).toBeInTheDocument();
    fireEvent.mouseLeave(prayerOrb);

    const specOrb = container.querySelector('[data-orb="special"]')?.nextElementSibling as HTMLButtonElement;
    expect(specOrb).not.toBeNull();
    fireEvent.mouseEnter(specOrb, { clientX: 50, clientY: 80 });
    expect(screen.getByText('Next +10%:')).toBeInTheDocument();
    expect(screen.getByText('12s')).toBeInTheDocument();
    expect(screen.getByText('Full 100%:')).toBeInTheDocument();
    expect(screen.getByText('1:12')).toBeInTheDocument();
  });
});
