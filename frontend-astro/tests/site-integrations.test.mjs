import {test} from 'node:test';
import assert from 'node:assert/strict';
import {siteIntegrations} from '../src/lib/site-integrations.ts';

test('production preserves existing Google IDs and configurable verification',()=>{
 assert.deepEqual(siteIntegrations({PREVIEW_MODE:'false'}),{gtmId:'GTM-PN53J4BW',adsenseClient:'ca-pub-3752361675797235',googleVerification:null});
 assert.deepEqual(siteIntegrations({PREVIEW_MODE:'false',NEXT_PUBLIC_GTM_ID:'GTM-ABC123',GOOGLE_SITE_VERIFICATION:' verification-token '}),{gtmId:'GTM-ABC123',adsenseClient:'ca-pub-3752361675797235',googleVerification:'verification-token'});
});
test('preview does not send visits to marketing providers; invalid GTM IDs cannot become scripts',()=>{
 for(const PREVIEW_MODE of [undefined,'true']){
  const config=siteIntegrations({PREVIEW_MODE});assert.equal(config.gtmId,null);assert.equal(config.adsenseClient,null);
 }
 for(const NEXT_PUBLIC_GTM_ID of ['',"GTM-ABC');alert(1)//",'<script>','G-ABC123'])assert.equal(siteIntegrations({PREVIEW_MODE:'false',NEXT_PUBLIC_GTM_ID}).gtmId,null);
});
