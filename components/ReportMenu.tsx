import { Button, Menu, MenuButton, MenuItem, MenuList, Portal } from '@chakra-ui/react';
import { REPORT_REASONS } from '../lib/community';

export default function ReportMenu({ label, onReport }: { label: string; onReport: (reason: string) => void }) {
  return (
    <Menu placement="bottom-end">
      <MenuButton as={Button} size="xs" variant="ghost" color="muted" aria-label={label}>Report</MenuButton>
      <Portal>
        <MenuList zIndex={1500} bg="surface" borderColor="line" fontSize="sm">
          {REPORT_REASONS.map((r) => (
            <MenuItem
              key={r.id} onClick={() => onReport(r.id)} bg="surface"
              _hover={{ bg: 'subtle' }} _focus={{ bg: 'subtle' }}
            >
              {r.label}
            </MenuItem>
          ))}
        </MenuList>
      </Portal>
    </Menu>
  );
}
