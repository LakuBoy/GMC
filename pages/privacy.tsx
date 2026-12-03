// What the app stores and where data goes. Keep this true: update it in the same change as any new
// stored field, outside service, cookie or tracking.
import { Alert, AlertDescription, AlertIcon, Box, Link, ListItem, Text, UnorderedList } from '@chakra-ui/react';
import Head from 'next/head';
import NextLink from 'next/link';
import type { ReactNode } from 'react';
import PageShell from '../components/PageShell';

const UPDATED = '3 December 2026';
// Public details, read when the app is built.
const OPERATOR = process.env.NEXT_PUBLIC_OPERATOR_NAME;
const CONTACT = process.env.NEXT_PUBLIC_PRIVACY_EMAIL;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box as="section">
      <Text as="h2" fontWeight={800} fontSize="lg" mb={2}>{title}</Text>
      <Box fontSize="sm" lineHeight="tall">{children}</Box>
    </Box>
  );
}

const Items = ({ children }: { children: ReactNode }) => <UnorderedList spacing={1} ps={1}>{children}</UnorderedList>;
const Term = ({ children }: { children: ReactNode }) => <Text as="strong">{children}</Text>;
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} isExternal rel="noopener noreferrer" textDecoration="underline">{children}</Link>
);

export default function Privacy() {
  return (
    <>
      <Head><title>Privacy · Places nearby</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <PageShell>
        <Box>
          <Text as="h1" fontSize="2xl" fontWeight={800}>Privacy</Text>
          <Text color="muted" fontSize="sm">Last updated: {UPDATED}</Text>
        </Box>

        {(!OPERATOR || !CONTACT) && (
          <Alert status="warning" rounded="lg" fontSize="sm">
            <AlertIcon />
            <AlertDescription>Draft: the name of who runs this site and a privacy contact have not been added yet.</AlertDescription>
          </Alert>
        )}

        <Section title="Who runs this site">
          <Text>
            Places nearby is run by {OPERATOR || '[name not added yet]'}. For questions about your data, or to ask
            for a copy, a correction or deletion, write to{' '}
            {CONTACT ? <Link href={`mailto:${CONTACT}`} textDecoration="underline">{CONTACT}</Link> : '[contact not added yet]'}.
          </Text>
        </Section>

        <Section title="Without an account">
          <Text mb={2}>You can browse, search and read reviews without signing in. To do that:</Text>
          <Items>
            <ListItem>Your search words and the map area you view are sent to our server so it can find places.</ListItem>
            <ListItem>
              Our server and the company that hosts it can receive your IP address, browser details and the pages and
              requests you make. These requests can include your search words and the map area.
            </ListItem>
            <ListItem>Your currency choice and light or dark mode are saved in your browser.</ListItem>
          </Items>
        </Section>

        <Section title="Ask">
          <Text>
            Where “Ask” is offered, what you type there is sent to our server, where an AI model turns it into
            search filters. A place name in it is sent to the OpenStreetMap search service. Do not include personal
            details. We do not save your words to our database or write them to our logs, but the server may keep
            them in memory for up to an hour to answer the same request again. To limit use, we store a code made
            from your IP address, which changes daily, with the time. These records are deleted when Ask is next
            used after they are a day old.
          </Text>
        </Section>

        <Section title="Trip plans">
          <Text>
            A trip request is handled like Ask, with the same limits and records. We do not save your plan. A share
            link holds the start date and the places in the plan, not your name or what you typed. Anyone who has the
            link can see them, and, like any web address, it can appear in server records and browser history.
          </Text>
        </Section>

        <Section title="Your location">
          <Text>
            We do not ask for your location when the site opens. Your browser asks only when you choose to use your
            location. If you have already allowed it for this site, the map uses it automatically when it opens.
            Your exact position and your distance to places are worked out in your browser, and we do not save your
            position to your account. The map then shows the area around you, and that area is sent to our server and
            the map service, so they can tell roughly where you are. You can turn permission off in your browser
            settings.
          </Text>
        </Section>

        <Section title="What we store when you have an account">
          <Items>
            <ListItem>
              <Term>Sign-in details:</Term> your email address. With Google sign-in, also your name, the address of
              your profile picture and your Google account identifier. We do not save the sign-in tokens Google
              returns, and we never receive your Google password.
            </ListItem>
            <ListItem><Term>Display name:</Term> the name you choose, if you set one.</ListItem>
            <ListItem><Term>Saved places:</Term> each place&apos;s name, type and map position.</ListItem>
            <ListItem><Term>Lists:</Term> the names you give them, which saved places are on them, and dates.</ListItem>
            <ListItem>
              <Term>What you add:</Term> ratings (overall and for details such as service and food), reviews, photos,
              “still open” answers and votes on local facts, with dates.
            </ListItem>
            <ListItem><Term>Reports:</Term> what you reported, the reason and the date.</ListItem>
            <ListItem><Term>Protection against abuse:</Term> the type and time of recent changes, to limit how often they can be made.</ListItem>
          </Items>
          <Text mt={2}>
            We use this to sign you in, show what you saved and added, and deal with spam and abuse.
          </Text>
        </Section>

        <Section title="What other people can see">
          <Items>
            <ListItem>
              Your reviews, ratings and photos are <Term>public</Term>. They show your chosen name, or your first name
              and last initial from Google, or “Visitor”, with the date. We never show your email address to other visitors.
            </ListItem>
            <ListItem>“Still open” answers and local-fact votes are shown as combined results without your name.</ListItem>
            <ListItem>Saved places and lists are not shown to other visitors, and moderation screens do not show them.</ListItem>
            <ListItem>
              Reported people are not told who reported them. The site&apos;s moderators see the reported content, the
              author&apos;s public name, and how many reports there are for each reason.
            </ListItem>
            <ListItem>
              People who run the site&apos;s database and services can access stored data, including who made a report.
            </ListItem>
          </Items>
        </Section>

        <Section title="Photos">
          <Text>
            Before saving a photo, we make a new copy without hidden details such as the location where it was taken.
            What can be seen in the picture stays. Each photo has a public web address: anyone who has it can open the
            photo, even if the photo is later hidden in the app. Other people may already have saved a copy. Do not
            upload private pictures, and ask before showing other people.
          </Text>
        </Section>

        <Section title="Reports and moderation">
          <Text>
            A review or photo reported by 3 people is hidden from other visitors in the app. It stays stored until it
            is removed. A moderator can remove it, or keep it and clear its reports. Removing your own review does not
            clear the reports made about it.
          </Text>
        </Section>

        <Section title="Cookies and browser storage">
          <Text>
            We use cookies to keep you signed in and to protect sign-in. A sign-in expires after about 30 days without
            use. Your browser also stores your currency and light or dark choice. Our app includes no advertising or
            analytics tracking.
          </Text>
        </Section>

        <Section title="Services we rely on">
          <Text mb={2}>These services handle some data. They may do so outside your country.</Text>
          <Items>
            <ListItem><Term>Neon</Term> stores the account database. <Out href="https://neon.com/privacy-policy">Privacy policy</Out></ListItem>
            <ListItem>
              <Term>Vercel Blob</Term> stores photo files. Your browser loads photos from it, so it receives your IP
              address. <Out href="https://vercel.com/legal/privacy-policy">Privacy policy</Out>
            </ListItem>
            <ListItem>
              <Term>Google</Term> handles Google sign-in if you choose it.{' '}
              <Out href="https://policies.google.com/privacy">Privacy policy</Out>
            </ListItem>
            <ListItem>
              <Term>OpenStreetMap services:</Term> your browser loads map images from OpenStreetMap, which receives your
              IP address and the areas you view. Our server sends search words, map areas or place numbers to
              OpenStreetMap search services and Overpass servers to find places.{' '}
              <Out href="https://osmfoundation.org/wiki/Privacy_Policy">OpenStreetMap Foundation policy</Out>
            </ListItem>
            <ListItem><Term>ExchangeRate-API:</Term> our server gets exchange rates from it without sending your details.</ListItem>
          </Items>
          <Text mt={2}>
            Links to place websites, WhatsApp and directions take you to other services, which have their own rules.
          </Text>
        </Section>

        <Section title="Keeping and deleting data">
          <Items>
            <ListItem>You can remove saved places, lists, photos and reviews, and change your ratings, answers and votes.</ListItem>
            <ListItem>We keep account data until you remove it or delete your account. Reports stay until a moderator clears them or a related account is deleted.</ListItem>
            <ListItem>Records used to limit changes are cleared when you make another change after they are a day old, or when you delete your account.</ListItem>
            <ListItem>Expired sign-in records may remain in the database for a time.</ListItem>
            <ListItem>
              <Link as={NextLink} href="/account" textDecoration="underline">Delete your account</Link> to remove your
              account details, saved places, lists, reviews, photos, answers, votes, reports you made and reports about you.
            </ListItem>
            <ListItem>
              Deletion does not immediately reach everything: temporary cached copies, server logs and service
              providers&apos; backups or history can remain for a time, and we cannot delete copies other people made.
            </ListItem>
          </Items>
        </Section>

        <Section title="Changes">
          <Text>When what we do with data changes, we will update this page and the date at the top.</Text>
        </Section>
      </PageShell>
    </>
  );
}
