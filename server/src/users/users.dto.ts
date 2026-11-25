import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsEmail, IsNumber, IsObject, IsOptional, IsString, IsUrl, Length, Matches, Max, Min, Validate, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/password';
import { EmptyAsAbsent, IsEnum, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';

const SITE_ROLES = ['admin', 'user'] as const;
export const PASSWORD_CHANGE_REASONS = ['new_account', 'reset'] as const;
export type PasswordChangeReason = (typeof PASSWORD_CHANGE_REASONS)[number];

export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{2,64}$/;
const USERNAME_MESSAGE = 'username must be 2 to 64 letters, digits, dots, underscores or hyphens';

/** IANA names only. Intl alone would also accept offsets such as +05:30, which don't follow daylight saving. */
@ValidatorConstraint({ name: 'isTimeZone' })
export class IsTimeZone implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string' || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }
  defaultMessage(): string {
    return 'timeZone must be an IANA time zone name, such as Asia/Kolkata';
  }
}

export class UserDto {
  @ApiProperty({ type: Number, example: 7 }) id!: number;
  @ApiProperty({ type: String, example: 'asha.rao' }) username!: string;
  @ApiProperty({ type: String, example: 'Asha Rao' }) displayName!: string;
  @ApiProperty({ type: String, example: 'asha.rao@example.com' }) email!: string;
  @ApiProperty({ type: String, nullable: true, example: 'E1042' }) employeeId!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Image URL. Null means show the initials (US-03).' }) avatarUrl!: string | null;
  @ApiProperty({ type: String, example: 'AR', description: 'One or two letters from the display name, for the default avatar.' }) initials!: string;
  @ApiProperty({ type: String, example: 'Asia/Kolkata', description: 'IANA name.' }) timeZone!: string;
  @ApiProperty({ type: Number, example: 40 }) weeklyCapacityHours!: number;
  @ApiProperty({ enum: SITE_ROLES, enumName: 'SiteRole', example: 'user' }) siteRole!: 'admin' | 'user';
  @ApiProperty({ type: Boolean, description: 'False once deactivated.' }) active!: boolean;
  @ApiProperty({
    enum: PASSWORD_CHANGE_REASONS,
    enumName: 'PasswordChangeReason',
    nullable: true,
    description: 'Set while the user must choose a new password (P-30), saying why. Until it clears, only GET /me, POST /me/password and sign-out are allowed.',
  })
  passwordChangeRequired!: PasswordChangeReason | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'US-04. Null if never signed in.' }) lastSignInAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class UserListDto extends PageInfoDto {
  @ApiProperty({ type: [UserDto] }) items!: UserDto[];
}

/** How a person appears beside work: assignee, lead, author. A deleted user reads "Former user" with no username (P-29). */
export class UserSummaryDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, nullable: true, description: 'Null for a deleted user.' }) username!: string | null;
  @ApiProperty({ type: String, example: 'Asha Rao' }) displayName!: string;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
  @ApiProperty({ type: String, example: 'AR' }) initials!: string;
  @ApiProperty({ type: Boolean, description: 'False when deactivated or deleted: show the greyed avatar.' }) active!: boolean;
}

export class UserSummaryListDto extends PageInfoDto {
  @ApiProperty({ type: [UserSummaryDto] }) items!: UserSummaryDto[];
}

export class ListUsersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Matches part of the display name, username or email.', maxLength: 100 })
  @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100)
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'active', 'deactivated'], default: 'all' })
  @IsOptional() @IsEnum(['all', 'active', 'deactivated'])
  status: 'all' | 'active' | 'deactivated' = 'all';
}

export class UserLookupQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Matches part of the display name, username or email.', maxLength: 100 })
  @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100)
  search?: string;

  @ApiPropertyOptional({ type: String, description: 'Only members of this space, such as for an assignee picker. 404 if the caller cannot see it.' })
  @IsOptional() @IsString()
  spaceKey?: string;
}

/** P-31: what a person may change on their own profile. */
export class UpdateProfileDto {
  @ApiPropertyOptional({ type: String, example: 'Asha Rao', minLength: 1, maxLength: 120 })
  @OmitOnly() @Trim() @IsString() @Length(1, 120)
  displayName?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'An https image URL, or null to go back to initials. Upload arrives with BE-5 (P-32).', maxLength: 2048 })
  @IsOptional() @Trim() @IsString() @Length(1, 2048) @IsUrl({ protocols: ['https'], require_protocol: true })
  avatarUrl?: string | null;

  @ApiPropertyOptional({ type: String, example: 'Asia/Kolkata', description: 'IANA name.' })
  @OmitOnly() @Validate(IsTimeZone)
  timeZone?: string;
}

/** Admin edit: the profile, plus what only admins change (P-31, US-05). */
export class UpdateUserDto extends UpdateProfileDto {
  // No @ in a username, so one person's username can never be another person's email at sign-in.
  @ApiPropertyOptional({ type: String, example: 'asha.rao', pattern: USERNAME_PATTERN.source })
  @OmitOnly() @Trim() @IsString() @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username?: string;

  @ApiPropertyOptional({ type: String, example: 'asha.rao@example.com', maxLength: 254 })
  @OmitOnly() @Trim() @IsString() @Length(1, 254) @IsEmail()
  email?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'E1042', minLength: 1, maxLength: 64 })
  @IsOptional() @Trim() @IsString() @Length(1, 64)
  employeeId?: string | null;

  @ApiPropertyOptional({ type: Number, example: 40, minimum: 0, maximum: 168 })
  @OmitOnly() @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 }) @Min(0) @Max(168)
  weeklyCapacityHours?: number;

  @ApiPropertyOptional({ enum: SITE_ROLES, enumName: 'SiteRole' })
  @OmitOnly() @IsEnum(SITE_ROLES)
  siteRole?: 'admin' | 'user';
}

/** Accounts are created by site admins (A-01). They choose their own password at first sign-in (P-30). */
// OmitType, not plain inheritance: an inherited "may be left out" rule would otherwise survive on the required fields.
export class CreateUserDto extends OmitType(UpdateUserDto, ['username', 'displayName', 'email'] as const) {
  @ApiProperty({ type: String, example: 'asha.rao', pattern: USERNAME_PATTERN.source })
  @Trim() @IsString() @Matches(USERNAME_PATTERN, { message: USERNAME_MESSAGE })
  username!: string;

  @ApiProperty({ type: String, example: 'Asha Rao', minLength: 1, maxLength: 120 })
  @Trim() @IsString() @Length(1, 120)
  displayName!: string;

  @ApiProperty({ type: String, example: 'asha.rao@example.com', maxLength: 254 })
  @Trim() @IsString() @Length(1, 254) @IsEmail()
  email!: string;

  @ApiProperty({ type: String, format: 'password', description: 'Temporary: they must change it at first sign-in.', minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH })
  @IsString() @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH)
  password!: string;
}

export class PasswordFieldDto {
  @ApiProperty({ type: String, format: 'password', minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH })
  @IsString() @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH)
  newPassword!: string;
}

export class ChangePasswordDto extends PasswordFieldDto {
  @ApiPropertyOptional({
    type: String,
    format: 'password',
    maxLength: PASSWORD_MAX_LENGTH,
    description: 'Required, except while passwordChangeRequired is set: the user has just signed in with the temporary one.',
  })
  @OmitOnly() @IsString() @Length(1, PASSWORD_MAX_LENGTH)
  currentPassword?: string;
}

export const PREFERENCE_KEY = /^[a-z][a-z0-9_-]{0,39}(:[A-Za-z0-9_-]{1,60})?$/;
export const PREFERENCE_MAX_BYTES = 16 * 1024;

export class PreferenceDto {
  @ApiProperty({ type: String, example: 'tabs:PTB' }) key!: string;
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true, description: 'Whatever the client stores. null when the preference has never been set (GET of one key only).' }) value!: Record<string, unknown> | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'null when the preference has never been set.' }) updatedAt!: string | null;
}

export class PreferenceListDto {
  @ApiProperty({ type: [PreferenceDto] }) items!: PreferenceDto[];
}

export class PutPreferenceDto {
  @ApiProperty({ type: 'object', additionalProperties: true, description: `A JSON object, up to ${PREFERENCE_MAX_BYTES / 1024} KB.` })
  @IsObject()
  value!: Record<string, unknown>;
}

export class AvatarUploadDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'JPEG, PNG or WebP, up to 2 MB.' }) file!: unknown;
}
