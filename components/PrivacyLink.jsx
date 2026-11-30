import { Link, Text } from '@chakra-ui/react';
import NextLink from 'next/link';

export default function PrivacyLink(props) {
  return (
    <Text fontSize="xs" color="muted" {...props}>
      <Link as={NextLink} href="/privacy" textDecoration="underline">Privacy</Link>
    </Text>
  );
}
