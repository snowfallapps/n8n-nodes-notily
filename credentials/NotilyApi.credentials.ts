import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class NotilyApi implements ICredentialType {
	name = 'notilyApi';

	displayName = 'Notily API';

	icon: Icon = { light: 'file:../nodes/Notily/notily.svg', dark: 'file:../nodes/Notily/notily.svg' };

	documentationUrl = 'https://notily.app/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'Create an API Endpoint in the Notily Console and copy its API token',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	// Authenticated and read-only. Never send a message merely to verify a credential.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.notily.app',
			url: '/api/v1/attachments/limits',
			method: 'GET',
			disableFollowRedirect: true,
		},
	};
}
